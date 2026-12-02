import { createHash } from 'node:crypto'
import type { PksCityName } from '@/lib/perhepiiri/pksAreas'
import {
  buildCanonicalTags,
  classifyCanonicalAgeLabels,
  classifyRegistrationStatus,
  defaultPriceText,
  isRecord,
  pricingStatusToIsFree,
  stripHtml,
  toIsoTimestamp,
} from '../classification'
import {
  normalizePksMunicipality,
  normalizeVenue,
  validateKainuuCoordinates,
  validatePksCoordinates,
} from '../geo/venueNormalizer'
import type { AppRegionId, KainuuCityName } from '../regions'
import type {
  CanonicalEvent,
  ContentCategory,
  FeedAdapterResult,
  PricingStatus,
} from '../types'

export const KIRKONTAPAHTUMAT_KML_URL =
  'https://www.kirkontapahtumat.fi/php/kml.php'
export const VANTAA_LUKKARI_EVENTS_URL =
  'https://www.vantaanseurakunnat.fi/wp-json/custom/v1/events'
export const VANTAA_LUKKARI_VENUES_URL =
  'https://www.vantaanseurakunnat.fi/wp-json/custom/v1/venues'

export const SEURAKUNNAT_DEFAULT_TIMEOUT_MS = 10_000
export const KIRKONTAPAHTUMAT_DAYS = ['0', '1', '2'] as const
export const KIRKONTAPAHTUMAT_CATEGORIES = ['1', '2'] as const

export interface SeurakunnatAdapterOptions {
  kmlBaseUrl?: string
  vantaaEventsUrl?: string
  vantaaVenuesUrl?: string
  region?: AppRegionId | 'all'
  timeoutMs?: number
  now?: Date
  fetchImpl?: typeof fetch
}

/**
 * Deterministic mapping of known PKS parish hostnames to their canonical municipality.
 * Non-PKS parish hostnames (e.g. Kerava, Nurmijärvi, Kirkkonummi, Luumäki) are excluded
 * so surrounding municipalities never leak into the PKS feed.
 */
const PKS_PARISH_HOST_TO_CITY: Record<string, PksCityName> = {
  'seurakuntatoolo.fi': 'Helsinki',
  'helsinginseurakunnat.fi': 'Helsinki',
  'kirkkohelsingissa.fi': 'Helsinki',
  'olauspetri.fi': 'Helsinki',
  'saksalainenseurakunta.fi': 'Helsinki',
  'matteusforsamling.fi': 'Helsinki',
  'johannesforsamling.fi': 'Helsinki',
  'petrusforsamling.fi': 'Helsinki',
  'espoonseurakunnat.fi': 'Espoo',
  'esboforsamlingar.fi': 'Espoo',
  'vantaanseurakunnat.fi': 'Vantaa',
  'kirkkovantaalla.fi': 'Vantaa',
  'vandaforsamling.fi': 'Vantaa',
  'kauniaistenseurakunta.fi': 'Kauniainen',
  'grankullaforsamling.fi': 'Kauniainen',
}

const KAINUU_PARISH_HOST_TO_CITY: Record<string, KainuuCityName> = {
  'kajaaninseurakunta.fi': 'Kajaani',
  'sotkamonseurakunta.fi': 'Sotkamo',
  'kuhmonseurakunta.fi': 'Kuhmo',
  'paltamonseurakunta.fi': 'Paltamo',
  'suomussalmenseurakunta.fi': 'Suomussalmi',
  'hyrynsalmenseurakunta.fi': 'Hyrynsalmi',
  'puolanganseurakunta.fi': 'Puolanka',
  'ristijarvenseurakunta.fi': 'Ristijärvi',
}

const PARISH_HOST_ORGANIZER_NAMES: Record<string, string> = {
  'seurakuntatoolo.fi': 'Töölön seurakunta',
  'helsinginseurakunnat.fi': 'Helsingin seurakunnat',
  'olauspetri.fi': 'Olaus Petri församling',
  'saksalainenseurakunta.fi': 'Saksalainen seurakunta',
  'espoonseurakunnat.fi': 'Espoon seurakunnat',
  'esboforsamlingar.fi': 'Esbo församlingar',
  'vantaanseurakunnat.fi': 'Vantaan seurakunnat',
  'kirkkovantaalla.fi': 'Vantaan seurakunnat',
  'kauniaistenseurakunta.fi': 'Kauniaisten seurakunta',
  'grankullaforsamling.fi': 'Grankulla svenska församling',
  'kajaaninseurakunta.fi': 'Kajaanin seurakunta',
  'sotkamonseurakunta.fi': 'Sotkamon seurakunta',
  'kuhmonseurakunta.fi': 'Kuhmon seurakunta',
  'paltamonseurakunta.fi': 'Paltamon seurakunta',
  'suomussalmenseurakunta.fi': 'Suomussalmen seurakunta',
  'hyrynsalmenseurakunta.fi': 'Hyrynsalmen seurakunta',
  'puolanganseurakunta.fi': 'Puolangan seurakunta',
  'ristijarvenseurakunta.fi': 'Ristijärven seurakunta',
}

const MENTAL_HEALTH_OR_SUPPORT_PATTERN =
  /itsemurh|itsetuho|sururyhm|läheisensä menettän|kriisi(?:apu|tuki|keskus|puhelin)?|keskusteluapu|turvakoti|perheneuvon|eroryhm|vertaistuk|mielentervey/i

const VANTAA_FAMILY_OR_YOUTH_TARGET_PATTERN =
  /laps|perhe|vauva|taaper|nuor(?!et\s+aikuiset)|kouluik|eskari|rippikoulu|kaikenik/i

const VANTAA_ADULT_ONLY_TARGET_PATTERN =
  /^(?:aikuiset|nuoret\s+aikuiset|seniorit|ikääntyneet|eläkeläiset)$/i

const VANTAA_FAMILY_TEXT_PATTERN =
  /\b(perhe|perhekerho|perhepäivä|lapsi|lapset|lapsiperhe|vauva|taapero|muskari|pyhäkoulu|nuori|nuoret|kerho|joululaul|joulunavaus|satutuokio|askartel|leikki)\b/i

function normalizeHostname(rawUrl: string): string | null {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '').toLowerCase()
  } catch {
    return null
  }
}

function getHelsinkiOffsetMinutes(utcGuessMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Helsinki',
    timeZoneName: 'shortOffset',
  }).formatToParts(new Date(utcGuessMs))
  const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+2'
  const match = tzPart.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/i)
  if (!match) return 120
  const sign = match[1] === '-' ? -1 : 1
  const hours = Number.parseInt(match[2], 10)
  const minutes = match[3] ? Number.parseInt(match[3], 10) : 0
  return sign * (hours * 60 + minutes)
}

/**
 * Converts a Finnish wall-clock date/time in `Europe/Helsinki` deterministically into an ISO-8601 UTC string.
 */
export function helsinkiWallTimeToIso(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): string | null {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null
  }
  const safeHour = Math.max(0, Math.min(23, hour))
  const safeMinute = Math.max(0, Math.min(59, minute))
  const naiveUtcMs = Date.UTC(year, month - 1, day, safeHour, safeMinute, 0, 0)
  const firstOffset = getHelsinkiOffsetMinutes(naiveUtcMs)
  let utcMs = naiveUtcMs - firstOffset * 60_000
  const refinedOffset = getHelsinkiOffsetMinutes(utcMs)
  if (refinedOffset !== firstOffset) {
    utcMs = naiveUtcMs - refinedOffset * 60_000
  }
  const date = new Date(utcMs)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

/**
 * Parses Finnish KML date strings like "Ti 1.12.2026 klo 13:30" or "30.11.2026 klo 9:30".
 */
function parseFinnishKmlDateTime(raw: string): string | null {
  const match = raw.match(
    /(\d{1,2})\.(\d{1,2})\.(\d{4})(?:.*?klo\s*(\d{1,2})[:.](\d{2}))?/i,
  )
  if (!match) return null
  const day = Number.parseInt(match[1], 10)
  const month = Number.parseInt(match[2], 10)
  const year = Number.parseInt(match[3], 10)
  const hour = match[4] ? Number.parseInt(match[4], 10) : 12
  const minute = match[5] ? Number.parseInt(match[5], 10) : 0
  return helsinkiWallTimeToIso(year, month, day, hour, minute)
}

function parseIsoDateAndTime(dateStr: string, timeStr?: string): string | null {
  const dateMatch = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!dateMatch) return null
  const year = Number.parseInt(dateMatch[1], 10)
  const month = Number.parseInt(dateMatch[2], 10)
  const day = Number.parseInt(dateMatch[3], 10)
  let hour = 10
  let minute = 0
  if (timeStr && timeStr.trim()) {
    const timeMatch = timeStr.trim().match(/^(\d{1,2})[:.](\d{2})/)
    if (timeMatch) {
      hour = Number.parseInt(timeMatch[1], 10)
      minute = Number.parseInt(timeMatch[2], 10)
    }
  }
  return helsinkiWallTimeToIso(year, month, day, hour, minute)
}

function classifyParishCategory(
  title: string,
  description: string | null,
  sourceLabel: string,
): {
  contentCategory: ContentCategory
  classificationTags: string[]
  classificationReason: string
} {
  const combined = `${title} ${description ?? ''}`
  if (MENTAL_HEALTH_OR_SUPPORT_PATTERN.test(combined)) {
    return {
      contentCategory: 'tuki-ja-mielenterveys',
      classificationTags: ['seurakunnat', 'tuki', 'mielenterveys'],
      classificationReason: `${sourceLabel}: suru-, kriisi- tai keskustelutuki`,
    }
  }
  return {
    contentCategory: 'perhe-ja-harrastus',
    classificationTags: ['seurakunnat', 'perheet'],
    classificationReason: `${sourceLabel}: lapsiperheiden tai nuorten seurakuntatapahtuma`,
  }
}

function buildParishClassificationHash(parts: {
  title: string
  description: string | null
  ageGroup: string
  branch: string
}): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        title: parts.title.trim().toLowerCase(),
        description: (parts.description ?? '').trim().toLowerCase(),
        ageGroup: parts.ageGroup.trim().toLowerCase(),
        branch: parts.branch,
      }),
    )
    .digest('hex')
}

function cleanVenueName(raw: string): string {
  return stripHtml(raw)
    .replace(/,\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function shortDeterministicHash(input: string): string {
  return createHash('sha256').update(input).digest('hex').slice(0, 12)
}

/**
 * Pure parser for a single `kirkontapahtumat.fi` KML document.
 */
export function parseKirkontapahtumatKml(
  kmlText: string,
  categoryCode: '1' | '2',
  nowMs: number = Date.now(),
  region: AppRegionId | 'all' = 'all',
): { rawCount: number; events: CanonicalEvent[] } {
  const placemarks = [...kmlText.matchAll(/<Placemark>([\s\S]*?)<\/Placemark>/gi)].map(
    (m) => m[1],
  )

  let rawCount = 0
  const events: CanonicalEvent[] = []
  const cutoffMs = nowMs - 2 * 60 * 60 * 1000 // keep events that started within last 2h (ongoing)

  for (const pm of placemarks) {
    const rawPlaceName = pm.match(/<name>([\s\S]*?)<\/name>/i)?.[1] ?? ''
    const placeName = cleanVenueName(rawPlaceName)
    const coordStr =
      pm.match(/<coordinates>([\s\S]*?)<\/coordinates>/i)?.[1]?.trim() ?? ''
    const [lonStr, latStr] = coordStr.split(',')
    const lon = Number(lonStr)
    const lat = Number(latStr)

    const desc =
      pm.match(/<description><!\[CDATA\[([\s\S]*?)\]\]><\/description>/i)?.[1] ??
      ''
    const blocks = desc
      .split(/<br\s*\/?>\s*<br\s*\/?>/i)
      .map((b) => b.replace(/^<br\s*\/?>/i, '').trim())
      .filter(Boolean)

    for (const block of blocks) {
      rawCount += 1

      const url = block.match(/href="([^"]+)"/i)?.[1]?.trim() || null
      const textParts = block
        .replace(/<a[\s\S]*?<\/a>/gi, '')
        .split(/<br\s*\/?>/i)
        .map((part) => stripHtml(part))
        .filter(Boolean)

      const title = textParts[0] ?? ''
      const timeStr = textParts[1] ?? ''
      if (!title || !timeStr) continue

      // Strictly require a recognized PKS or Kainuu parish hostname for the requested region.
      const host = url ? normalizeHostname(url) : null
      const pksCity =
        region !== 'kajaani' && host ? (PKS_PARISH_HOST_TO_CITY[host] ?? null) : null
      const kainuuCity =
        region !== 'pks' && host ? (KAINUU_PARISH_HOST_TO_CITY[host] ?? null) : null
      const parishCity = pksCity ?? kainuuCity
      if (!parishCity) continue

      const startTime = parseFinnishKmlDateTime(timeStr)
      if (!startTime) continue
      if (Date.parse(startTime) < cutoffMs) continue

      // Validate coordinates deterministically against region bounds & claimed city
      const hasRawCoords = Number.isFinite(lat) && Number.isFinite(lon)
      const coordValid = hasRawCoords
        ? pksCity
          ? validatePksCoordinates(lat, lon, pksCity).valid
          : validateKainuuCoordinates(lat, lon).valid
        : false

      const venue = normalizeVenue({
        name: placeName || parishCity,
        streetAddress: null,
        postalCode: null,
        municipality: parishCity,
        ...(coordValid ? { coords: { lat, lon } } : {}),
        sourceRef: host ? `kirkontapahtumat:${host}:${placeName}` : null,
      })

      const ageHint =
        categoryCode === '2' ? 'nuoret 13-18v' : 'lapset ja perheet'
      const ageGroups = classifyCanonicalAgeLabels({
        ageValues: [ageHint],
        contextText: `${title} ${placeName}`,
      })
      const ageGroup = ageGroups.join(', ')

      const pricingStatus: PricingStatus = 'free'
      const canonicalTags = buildCanonicalTags({
        title,
        description: '',
        ageLabels: ageGroups,
        classificationData: [ageHint, host ?? ''],
        pricingStatus,
      })

      const categoryLabel =
        categoryCode === '2'
          ? 'Kirkontapahtumat.fi (Nuorille)'
          : 'Kirkontapahtumat.fi (Lapsille ja perheille)'
      const semantic = classifyParishCategory(title, null, categoryLabel)

      const sourceId = `kt-${shortDeterministicHash(`${url ?? ''}|${title}|${startTime}|${venue.venueKey}`)}`
      const organizerName = (host && PARISH_HOST_ORGANIZER_NAMES[host]) || null
      const organizerUrl = host ? `https://www.${host}/tapahtumat` : null

      events.push({
        id: `srk-${sourceId}`,
        sourceId,
        source: 'seurakunnat',
        title,
        description: null,
        startTime,
        endTime: null,
        recurrenceEnd: null,
        ageGroup,
        ageGroups,
        isFree: pricingStatusToIsFree(pricingStatus),
        pricingStatus,
        priceText: defaultPriceText(pricingStatus),
        registrationStatus: classifyRegistrationStatus({
          title,
          description: null,
        }),
        url,
        organizerName,
        organizerUrl,
        language: 'fi',
        tags: Array.from(
          new Set([
            'seurakunnat',
            'kirkontapahtumat',
            categoryCode === '2' ? 'nuoret' : 'lapset-ja-perheet',
            ...canonicalTags,
          ]),
        ),
        contentCategory: semantic.contentCategory,
        classificationTags: semantic.classificationTags,
        classificationMethod: 'deterministic',
        classificationReason: semantic.classificationReason,
        classificationHash: buildParishClassificationHash({
          title,
          description: null,
          ageGroup,
          branch: 'kirkontapahtumat-kml',
        }),
        needsGenAiClassification: false,
        venue,
      })
    }
  }

  return { rawCount, events }
}

interface VantaaLukkariTaxonomyTerm {
  id?: number
  name?: string
  slug?: string
}

interface VantaaLukkariVenueRecord {
  id?: number
  title?: string
  meta?: {
    venue_address?: string
    venue_map_url?: string
  }
}

interface VantaaLukkariEventRecord {
  id?: number
  event_id?: string | number | null
  start_date?: string
  start_time?: string
  end_date?: string
  end_time?: string
  name?: string
  excerpt?: string
  description?: string
  url?: string
  meta?: {
    pwd_place_name?: string
    pwd_paid?: boolean
    pwd_price?: string
    pwd_cancelled?: boolean
  }
  taxonomies?: {
    pwd_events_category?: VantaaLukkariTaxonomyTerm[]
    srk_tax?: VantaaLukkariTaxonomyTerm[]
    pwd_events_target_group?: VantaaLukkariTaxonomyTerm[]
    luk_pwd_events_venues?: VantaaLukkariTaxonomyTerm[]
  }
}

/**
 * Deterministically extracts `{ lat, lon }` from Google Maps URLs stored in Lukkari venues
 * (`!3d<lat>!4d<lon>`, `@<lat>,<lon>`, or `ll=<lat>,<lon>`).
 */
export function extractCoordsFromGoogleMapsUrl(
  rawUrl: string | null | undefined,
): { lat: number; lon: number } | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null
  const decoded = rawUrl.replace(/&amp;/g, '&')

  // 1. Exact pin marker `!3d<lat>!4d<lon>`
  const pinMatch = decoded.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/)
  if (pinMatch) {
    const lat = Number(pinMatch[1])
    const lon = Number(pinMatch[2])
    if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon }
  }

  // 2. Embed `ll=<lat>,<lon>`
  const llMatch = decoded.match(/[?&]ll=(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/)
  if (llMatch) {
    const lat = Number(llMatch[1])
    const lon = Number(llMatch[2])
    if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon }
  }

  // 3. Viewport center `@<lat>,<lon>`
  const atMatch = decoded.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/)
  if (atMatch) {
    const lat = Number(atMatch[1])
    const lon = Number(atMatch[2])
    if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon }
  }

  return null
}

function parseVantaaAddress(rawAddress: string | null | undefined): {
  streetAddress: string | null
  postalCode: string | null
  municipality: PksCityName | null
  hasExplicitNonPksCity: boolean
} {
  if (!rawAddress || typeof rawAddress !== 'string') {
    return {
      streetAddress: null,
      postalCode: null,
      municipality: null,
      hasExplicitNonPksCity: false,
    }
  }
  const cleaned = stripHtml(rawAddress)
  if (!cleaned || /^PL\s+\d+/i.test(cleaned)) {
    return {
      streetAddress: null,
      postalCode: null,
      municipality: null,
      hasExplicitNonPksCity: false,
    }
  }

  const postalMatch = cleaned.match(/\b(\d{5})\b/)
  const postalCode = postalMatch ? postalMatch[1] : null
  const pksCity = normalizePksMunicipality(cleaned)

  // Detect explicit non-PKS cities like Rajamäki, Nurmijärvi, Lohja, Tuusula
  const hasExplicitNonPksCity =
    !pksCity &&
    /\b(rajamäki|nurmijärvi|tuusula|kerava|järvenpää|sipoo|kirkkonummi|lohja|porvoo|vihti)\b/i.test(
      cleaned,
    )

  const streetPart = cleaned
    .split(',')[0]
    ?.replace(/\b\d{5}\b.*$/, '')
    .trim()

  return {
    streetAddress: streetPart || null,
    postalCode,
    municipality: pksCity,
    hasExplicitNonPksCity,
  }
}

function normalizeVenueLookupKey(name: string): string {
  return stripHtml(name)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function isVantaaFamilyOrYouthEvent(
  event: VantaaLukkariEventRecord,
  title: string,
  description: string,
): boolean {
  const targetNames = (event.taxonomies?.pwd_events_target_group ?? [])
    .map((t) => stripHtml(t.name ?? ''))
    .filter(Boolean)
  const categoryNames = (event.taxonomies?.pwd_events_category ?? [])
    .map((t) => stripHtml(t.name ?? ''))
    .filter(Boolean)

  const hasFamilyTarget = targetNames.some((n) =>
    VANTAA_FAMILY_OR_YOUTH_TARGET_PATTERN.test(n),
  )
  if (hasFamilyTarget) return true

  const allTargetsAdultOnly =
    targetNames.length > 0 &&
    targetNames.every((n) => VANTAA_ADULT_ONLY_TARGET_PATTERN.test(n))
  if (allTargetsAdultOnly) return false

  const combinedText = `${title} ${description} ${categoryNames.join(' ')}`
  return VANTAA_FAMILY_TEXT_PATTERN.test(combinedText)
}

/**
 * Pure mapper converting Vantaa Lukkari REST JSON events + venues into CanonicalEvent[].
 */
export function normalizeVantaaLukkariEvents(
  rawEvents: readonly VantaaLukkariEventRecord[],
  rawVenues: readonly VantaaLukkariVenueRecord[],
  nowMs: number = Date.now(),
): CanonicalEvent[] {
  const venueByNormName = new Map<string, VantaaLukkariVenueRecord>()
  for (const v of rawVenues) {
    if (typeof v.title === 'string' && v.title.trim()) {
      venueByNormName.set(normalizeVenueLookupKey(v.title), v)
    }
  }

  const cutoffMs = nowMs - 2 * 60 * 60 * 1000
  const results: CanonicalEvent[] = []

  for (const raw of rawEvents) {
    if (!raw.id || raw.meta?.pwd_cancelled === true) continue

    const title = stripHtml(raw.name ?? '')
    if (!title) continue

    const description =
      stripHtml(raw.excerpt || raw.description || '').slice(0, 1000) || null

    if (!isVantaaFamilyOrYouthEvent(raw, title, description ?? '')) {
      continue
    }

    const startTime = raw.start_date
      ? parseIsoDateAndTime(raw.start_date, raw.start_time)
      : null
    if (!startTime) continue

    const endTime = raw.end_date
      ? parseIsoDateAndTime(raw.end_date, raw.end_time || '23:59')
      : null

    const effectiveEndMs = Date.parse(endTime ?? startTime)
    if (effectiveEndMs < cutoffMs) continue

    // Resolve venue from luk_pwd_events_venues taxonomy joined against /venues catalog
    const venueTerms = raw.taxonomies?.luk_pwd_events_venues ?? []
    let matchedVenue: VantaaLukkariVenueRecord | undefined
    for (const term of venueTerms) {
      if (!term.name) continue
      const found = venueByNormName.get(normalizeVenueLookupKey(term.name))
      if (found) {
        matchedVenue = found
        break
      }
    }

    const rawPlaceName =
      matchedVenue?.title ||
      venueTerms[0]?.name ||
      raw.meta?.pwd_place_name ||
      'Vantaan seurakunnat'
    const parsedAddr = parseVantaaAddress(
      matchedVenue?.meta?.venue_address || raw.meta?.pwd_place_name,
    )

    // Skip events explicitly outside PKS (e.g. camp centers in Rajamäki/Nurmijärvi)
    if (parsedAddr.hasExplicitNonPksCity) continue

    const extractedCoords = extractCoordsFromGoogleMapsUrl(
      matchedVenue?.meta?.venue_map_url,
    )
    const municipality: PksCityName = parsedAddr.municipality ?? 'Vantaa'

    const venue = normalizeVenue({
      name: cleanVenueName(rawPlaceName),
      streetAddress: parsedAddr.streetAddress,
      postalCode: parsedAddr.postalCode,
      municipality,
      ...(extractedCoords ? { coords: extractedCoords } : {}),
      sourceRef: matchedVenue?.id
        ? `vantaa-lukkari:venue:${matchedVenue.id}`
        : `vantaa-lukkari:event:${raw.id}`,
    })

    const targetLabels = (raw.taxonomies?.pwd_events_target_group ?? [])
      .map((t) => stripHtml(t.name ?? ''))
      .filter(Boolean)
    const categoryLabels = (raw.taxonomies?.pwd_events_category ?? [])
      .map((t) => stripHtml(t.name ?? ''))
      .filter(Boolean)

    const ageGroups = classifyCanonicalAgeLabels({
      ageValues: [targetLabels],
      contextText: `${title} ${description ?? ''}`,
    })
    const ageGroup = ageGroups.join(', ')

    const isPaid = raw.meta?.pwd_paid === true
    const pricingStatus: PricingStatus = isPaid ? 'paid' : 'free'
    const rawPriceText = stripHtml(raw.meta?.pwd_price ?? '')
    const priceText =
      isPaid && rawPriceText ? rawPriceText : defaultPriceText(pricingStatus)

    const canonicalTags = buildCanonicalTags({
      title,
      description: description ?? '',
      ageLabels: ageGroups,
      classificationData: [targetLabels, categoryLabels],
      pricingStatus,
    })

    const semantic = classifyParishCategory(
      title,
      description,
      'Vantaan seurakunnat (Lukkari)',
    )
    const organizerName =
      stripHtml(raw.taxonomies?.srk_tax?.[0]?.name ?? '') ||
      'Vantaan seurakunnat'

    const sourceId = `vantaa-${raw.id}`
    results.push({
      id: `srk-${sourceId}`,
      sourceId,
      source: 'seurakunnat',
      title,
      description,
      startTime,
      endTime,
      recurrenceEnd: null,
      ageGroup,
      ageGroups,
      isFree: pricingStatusToIsFree(pricingStatus),
      pricingStatus,
      priceText,
      registrationStatus: classifyRegistrationStatus({
        title,
        description,
        extraText: [raw.excerpt, raw.meta ? JSON.stringify(raw.meta) : '']
          .filter(Boolean)
          .join(' '),
      }),
      url: typeof raw.url === 'string' && raw.url.trim() ? raw.url.trim() : null,
      organizerName,
      organizerUrl: 'https://www.vantaanseurakunnat.fi/tapahtumat',
      language: 'fi',
      tags: Array.from(
        new Set(['seurakunnat', 'vantaan-seurakunnat', ...canonicalTags]),
      ),
      contentCategory: semantic.contentCategory,
      classificationTags: semantic.classificationTags,
      classificationMethod: 'deterministic',
      classificationReason: semantic.classificationReason,
      classificationHash: buildParishClassificationHash({
        title,
        description,
        ageGroup,
        branch: 'vantaa-lukkari',
      }),
      needsGenAiClassification: false,
      venue,
    })
  }

  return results
}

/**
 * Dual-branch deterministic PKS parishes adapter (`seurakunnat`):
 * - Branch A: `kirkontapahtumat.fi` KML (`d=0..2` x `c=1,2`) for Helsinki/Töölö, Espoo, Kauniainen
 * - Branch B: `vantaanseurakunnat.fi` Lukkari WordPress REST JSON (`events` + `venues`) for Vantaa
 */
export async function fetchSeurakunnatEvents(
  options: SeurakunnatAdapterOptions = {},
): Promise<FeedAdapterResult> {
  const startedAt = Date.now()
  const kmlBaseUrl = options.kmlBaseUrl ?? KIRKONTAPAHTUMAT_KML_URL
  const vantaaEventsUrl = options.vantaaEventsUrl ?? VANTAA_LUKKARI_EVENTS_URL
  const vantaaVenuesUrl = options.vantaaVenuesUrl ?? VANTAA_LUKKARI_VENUES_URL
  const timeoutMs = options.timeoutMs ?? SEURAKUNNAT_DEFAULT_TIMEOUT_MS
  const region = options.region ?? 'all'
  const nowMs = options.now?.getTime() ?? startedAt
  const fetchImpl = options.fetchImpl ?? fetch

  const errors: string[] = []
  let rawCount = 0
  const dedupedById = new Map<string, CanonicalEvent>()

  // Branch A: 6 parallel KML fetches (d=0,1,2 x c=1,2)
  const kmlJobs: Array<{ d: '0' | '1' | '2'; c: '1' | '2' }> = []
  for (const d of KIRKONTAPAHTUMAT_DAYS) {
    for (const c of KIRKONTAPAHTUMAT_CATEGORIES) {
      kmlJobs.push({ d, c })
    }
  }

  const branchAPromise = Promise.all(
    kmlJobs.map(async ({ d, c }) => {
      const url = `${kmlBaseUrl}?d=${d}&c=${c}&sv=0&s=&dummy=1`
      try {
        const res = await fetchImpl(url, {
          headers: { Accept: 'application/vnd.google-earth.kml+xml, application/xml, text/xml, */*' },
          cache: 'no-store',
          signal: AbortSignal.timeout(timeoutMs),
        })
        if (!res.ok) {
          return { rawCount: 0, events: [] as CanonicalEvent[], error: `kml(d=${d},c=${c}):HTTP_${res.status}` }
        }
        const text = await res.text()
        const parsed = parseKirkontapahtumatKml(text, c, nowMs, region)
        return { ...parsed, error: undefined }
      } catch (err) {
        const msg =
          err instanceof Error && err.name === 'TimeoutError'
            ? 'FETCH_TIMEOUT'
            : err instanceof Error
              ? err.message
              : 'FETCH_FAILED'
        return { rawCount: 0, events: [] as CanonicalEvent[], error: `kml(d=${d},c=${c}):${msg}` }
      }
    }),
  )

  // Branch B: Vantaa Lukkari REST JSON (PKS-only; skipped when syncing Kajaani only)
  const branchBPromise =
    region === 'kajaani'
      ? Promise.resolve({
          rawCount: 0,
          events: [] as CanonicalEvent[],
          error: undefined as string | undefined,
        })
      : (async () => {
    try {
      const [evRes, venRes] = await Promise.all([
        fetchImpl(`${vantaaEventsUrl}?per_page=100&lang=fi`, {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          signal: AbortSignal.timeout(timeoutMs),
        }),
        fetchImpl(`${vantaaVenuesUrl}?per_page=100&lang=fi`, {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          signal: AbortSignal.timeout(timeoutMs),
        }),
      ])
      if (!evRes.ok) {
        return { rawCount: 0, events: [] as CanonicalEvent[], error: `vantaa-events:HTTP_${evRes.status}` }
      }
      const evJson = (await evRes.json()) as unknown
      const rawEvents = Array.isArray(evJson)
        ? (evJson.filter(isRecord) as VantaaLukkariEventRecord[])
        : []
      const rawVenues =
        venRes.ok
          ? (((await venRes.json()) as unknown[]).filter(
              isRecord,
            ) as VantaaLukkariVenueRecord[])
          : []

      const normalized = normalizeVantaaLukkariEvents(rawEvents, rawVenues, nowMs)
      return { rawCount: rawEvents.length, events: normalized, error: undefined }
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'TimeoutError'
          ? 'FETCH_TIMEOUT'
          : err instanceof Error
            ? err.message
            : 'FETCH_FAILED'
      return { rawCount: 0, events: [] as CanonicalEvent[], error: `vantaa:${msg}` }
    }
  })()

  const [kmlResults, vantaaResult] = await Promise.all([
    branchAPromise,
    branchBPromise,
  ])

  for (const res of kmlResults) {
    rawCount += res.rawCount
    if (res.error) errors.push(res.error)
    for (const evt of res.events) {
      if (!dedupedById.has(evt.id)) {
        dedupedById.set(evt.id, evt)
      }
    }
  }

  rawCount += vantaaResult.rawCount
  if (vantaaResult.error) errors.push(vantaaResult.error)
  for (const evt of vantaaResult.events) {
    if (!dedupedById.has(evt.id)) {
      dedupedById.set(evt.id, evt)
    }
  }

  const events = Array.from(dedupedById.values()).sort((a, b) =>
    a.startTime.localeCompare(b.startTime),
  )

  const fetchedAt = toIsoTimestamp(Date.now()) ?? new Date().toISOString()

  return {
    source: 'seurakunnat',
    events,
    fetchedAt,
    rawCount,
    filteredCount: events.length,
    durationMs: Date.now() - startedAt,
    ...(errors.length > 0 ? { error: errors.join('; ') } : {}),
  }
}
