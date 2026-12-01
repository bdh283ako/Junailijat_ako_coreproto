import { createHash } from 'node:crypto'
import {
  buildCanonicalTags,
  classifyCanonicalAgeLabels,
  classifyPricing,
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
  validatePksCoordinates,
} from '../geo/venueNormalizer'
import type {
  CanonicalEvent,
  ContentCategory,
  FeedAdapterResult,
} from '../types'

export const KARO_EVENTPULSE_DEFAULT_URL =
  'https://eventpulsebyjunailijat.ai.studio/api/events/feed.jsonld?horizon=all'

export const KARO_EVENTPULSE_DEFAULT_TIMEOUT_MS = 10_000

export interface KaroEventPulseAdapterOptions {
  feedUrl?: string
  timeoutMs?: number
  now?: Date
  fetchImpl?: typeof fetch
}

/**
 * Deterministic bridge from Karo EventPulse English Schema.org keywords
 * into Finnish taxonomy terms understood by our unified 14-theme classifier
 * (`buildCanonicalTags` / `classifyCanonicalThemeTags`).
 */
const KARO_KEYWORD_TO_FINNISH_HINTS: Record<string, string> = {
  'family cafe': 'perhekahvila avoin kohtaamispaikka',
  'music & rhyme': 'muskari musiikki laulu',
  'crafts & play': 'askartelu leikki työpaja',
  storytime: 'satutuokio lukeminen tarina',
  'baby & toddler': 'vauva taapero',
  'whole family': 'koko perhe kaikenikäisille',
  'family & kids': 'lapset perheet',
  'free entry': 'maksuton',
  'drop-in': 'drop-in ei ennakkoilmoittautumista',
}

const MENTAL_HEALTH_OR_SUPPORT_PATTERN =
  /itsemurh|itsetuho|sururyhm|läheisensä menettän|kriisi(?:apu|tuki|keskus|puhelin)?|keskusteluapu|turvakoti|perheneuvon|eroryhm|vertaistuk|mielentervey/i

function parseOptionalNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.trim())
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function extractStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean)
  }
  if (typeof value === 'string' && value.trim()) {
    return value
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
  }
  return []
}

function normalizeKaroSourceId(rawId: unknown, fallbackSeed: string): string {
  if (typeof rawId === 'string' && rawId.trim()) {
    const cleaned = rawId
      .trim()
      .replace(/^urn:eventpulse:/i, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 96)
    if (cleaned) return cleaned
  }
  return createHash('sha256').update(fallbackSeed).digest('hex').slice(0, 20)
}

function mapKaroTypicalAgeRange(
  rawRange: unknown,
  title: string,
): string | null {
  if (typeof rawRange !== 'string' || !rawRange.trim()) return null
  const lower = rawRange.trim().toLowerCase()
  if (lower === 'all ages' || lower === 'all') return 'Kaikenikäisille'
  // Avoid tagging "Vauvakerho" as both 0-1v and 1-3v if title is strictly baby-focused
  if (lower === '0-3' && /\bvauva(?:kerho|muskari|kahvila|treffit)\b/i.test(title)) {
    return '0-1'
  }
  return rawRange.trim()
}

function classifyKaroCategory(
  title: string,
  description: string | null,
): { contentCategory: ContentCategory; classificationTags: string[] } {
  const combined = `${title} ${description ?? ''}`
  if (MENTAL_HEALTH_OR_SUPPORT_PATTERN.test(combined)) {
    return {
      contentCategory: 'tuki-ja-mielenterveys',
      classificationTags: ['karo-eventpulse', 'tuki', 'mielenterveys'],
    }
  }
  return {
    contentCategory: 'perhe-ja-harrastus',
    classificationTags: ['karo-eventpulse', 'perheet'],
  }
}

export function normalizeKaroEventRow(
  rawItem: unknown,
  nowMs: number = Date.now(),
): CanonicalEvent | null {
  if (!isRecord(rawItem)) return null
  const row = isRecord(rawItem.item) ? rawItem.item : rawItem

  const title = typeof row.name === 'string' ? stripHtml(row.name) : ''
  if (!title) return null

  const startTime = toIsoTimestamp(row.startDate)
  if (!startTime) return null
  const endTime = toIsoTimestamp(row.endDate)

  // Drop past events (2h grace window matching other adapters)
  const effectiveEndMs = Date.parse(endTime ?? startTime)
  if (!Number.isFinite(effectiveEndMs) || effectiveEndMs < nowMs - 2 * 60 * 60 * 1000) {
    return null
  }

  const description =
    typeof row.description === 'string' && row.description.trim()
      ? stripHtml(row.description)
      : null

  // Location & geo validation (strictly Capital Region / Pääkaupunkiseutu)
  const loc = isRecord(row.location) ? row.location : null
  const addr = loc && isRecord(loc.address) ? loc.address : null
  const geo = loc && isRecord(loc.geo) ? loc.geo : null

  const rawMunicipality =
    (addr && typeof addr.addressLocality === 'string' ? addr.addressLocality : null) ??
    null
  const municipality = normalizePksMunicipality(rawMunicipality)

  const rawLat = geo ? parseOptionalNumber(geo.latitude) : null
  const rawLon = geo ? parseOptionalNumber(geo.longitude) : null
  const coordCheck =
    rawLat !== null && rawLon !== null
      ? validatePksCoordinates(rawLat, rawLon, municipality)
      : null
  const validCoordsTuple: [number, number] | null =
    coordCheck?.valid && rawLat !== null && rawLon !== null ? [rawLat, rawLon] : null

  if (!municipality && !validCoordsTuple) {
    return null
  }

  const venueName =
    (loc && typeof loc.name === 'string' && stripHtml(loc.name)) ||
    (addr && typeof addr.streetAddress === 'string' && stripHtml(addr.streetAddress)) ||
    municipality ||
    'Pääkaupunkiseutu'

  const streetAddress =
    addr && typeof addr.streetAddress === 'string' && addr.streetAddress.trim()
      ? stripHtml(addr.streetAddress)
      : null
  const postalCode =
    addr && typeof addr.postalCode === 'string' && addr.postalCode.trim()
      ? addr.postalCode.trim()
      : null
  const district =
    addr && typeof addr.addressRegion === 'string' && addr.addressRegion.trim()
      ? stripHtml(addr.addressRegion)
      : null

  const venue = normalizeVenue({
    name: venueName,
    streetAddress,
    postalCode,
    municipality: municipality ?? 'Helsinki',
    district,
    coords: validCoordsTuple,
    sourceRef: typeof row['@id'] === 'string' ? row['@id'] : null,
  })

  // Organizer
  const org = isRecord(row.organizer) ? row.organizer : null
  const organizerName =
    (org && typeof org.name === 'string' && stripHtml(org.name)) ||
    (typeof row.organizer === 'string' && stripHtml(row.organizer)) ||
    null
  const organizerUrl =
    org && typeof org.url === 'string' && org.url.trim() ? org.url.trim() : null

  // Keywords & unified Finnish taxonomy bridge
  const rawKeywords = extractStringArray(row.keywords)
  const finnishKeywordHints = rawKeywords
    .map((kw) => KARO_KEYWORD_TO_FINNISH_HINTS[kw.toLowerCase()] ?? kw)
    .filter(Boolean)

  // Pricing
  const offers = isRecord(row.offers) ? row.offers : null
  const hasFreeKeyword = rawKeywords.some((kw) => kw.toLowerCase() === 'free entry')
  const explicitFree =
    typeof row.isAccessibleForFree === 'boolean'
      ? row.isAccessibleForFree
      : hasFreeKeyword
        ? true
        : undefined
  const pricingStatus = classifyPricing([offers, offers?.price], explicitFree)
  const priceText = defaultPriceText(pricingStatus)

  // Age groups via unified classifier
  const mappedAgeHint = mapKaroTypicalAgeRange(row.typicalAgeRange, title)
  const ageGroups = classifyCanonicalAgeLabels({
    ageValues: mappedAgeHint ? [mappedAgeHint] : [],
    contextText: `${title} ${description ?? ''} ${finnishKeywordHints.join(' ')}`,
  })
  const ageGroup = ageGroups.join(', ')

  // Unified canonical tags (14-theme PTV/OKM/YSO taxonomy)
  const canonicalTags = buildCanonicalTags({
    title,
    description: description ?? '',
    ageLabels: ageGroups,
    classificationData: [finnishKeywordHints],
    pricingStatus,
  })

  // Registration status (captures Drop-In and Finnish phrases deterministically)
  const registrationStatus = classifyRegistrationStatus({
    title,
    description,
    extraText: [...rawKeywords, ...finnishKeywordHints].join(' '),
  })

  const semantic = classifyKaroCategory(title, description)

  const url =
    (typeof row.url === 'string' && row.url.trim()) ||
    (offers && typeof offers.url === 'string' && offers.url.trim()) ||
    organizerUrl ||
    null

  const sourceId = normalizeKaroSourceId(
    row['@id'],
    `${title}|${startTime}|${venue.venueKey}`,
  )

  const classificationHash = createHash('sha256')
    .update(
      JSON.stringify({
        source: 'karo-eventpulse',
        title,
        description,
        ageGroup,
        tags: canonicalTags,
      }),
    )
    .digest('hex')

  return {
    id: `karo-${sourceId}`,
    sourceId,
    source: 'karo-eventpulse',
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
    registrationStatus,
    url,
    organizerName,
    organizerUrl,
    language:
      typeof row.inLanguage === 'string' && row.inLanguage.trim()
        ? row.inLanguage.trim().toLowerCase().slice(0, 8)
        : 'fi',
    tags: Array.from(new Set(['karo-eventpulse', ...canonicalTags])),
    contentCategory: semantic.contentCategory,
    classificationTags: semantic.classificationTags,
    classificationMethod: 'deterministic',
    classificationReason: 'Karo EventPulse JSON-LD kanonisoitu yhtenäiseen taksonomiaan',
    classificationHash,
    needsGenAiClassification: false,
    venue,
  }
}

export async function fetchKaroEventPulseEvents(
  options: KaroEventPulseAdapterOptions = {},
): Promise<FeedAdapterResult> {
  const startedMs = Date.now()
  const nowMs = (options.now ?? new Date()).getTime()
  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? KARO_EVENTPULSE_DEFAULT_TIMEOUT_MS
  const feedUrl =
    options.feedUrl?.trim() ||
    process.env.KARO_EVENTPULSE_URL?.trim() ||
    KARO_EVENTPULSE_DEFAULT_URL

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetchImpl(feedUrl, {
      signal: controller.signal,
      headers: {
        Accept: 'application/ld+json, application/json',
        'User-Agent': 'Junailijat-PerhePiiri/1.0',
      },
      cache: 'no-store',
    })

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} from ${feedUrl}`)
    }

    const payload = (await response.json()) as unknown
    const rawItems: unknown[] = Array.isArray(payload)
      ? payload
      : isRecord(payload) && Array.isArray(payload.itemListElement)
        ? payload.itemListElement
        : isRecord(payload) && Array.isArray(payload['@graph'])
          ? payload['@graph']
          : isRecord(payload) && Array.isArray(payload.events)
            ? payload.events
            : []

    const dedupById = new Map<string, CanonicalEvent>()
    for (const rawItem of rawItems) {
      const normalized = normalizeKaroEventRow(rawItem, nowMs)
      if (!normalized) continue
      dedupById.set(normalized.id, normalized)
    }

    const events = Array.from(dedupById.values()).sort(
      (a, b) => Date.parse(a.startTime) - Date.parse(b.startTime),
    )

    return {
      source: 'karo-eventpulse',
      events,
      fetchedAt: new Date().toISOString(),
      rawCount: rawItems.length,
      filteredCount: events.length,
      durationMs: Date.now() - startedMs,
    }
  } catch (error) {
    return {
      source: 'karo-eventpulse',
      events: [],
      fetchedAt: new Date().toISOString(),
      rawCount: 0,
      filteredCount: 0,
      durationMs: Date.now() - startedMs,
      error:
        error instanceof Error
          ? error.message
          : 'Karo EventPulse -syötteen nouto epäonnistui',
    }
  } finally {
    clearTimeout(timer)
  }
}
