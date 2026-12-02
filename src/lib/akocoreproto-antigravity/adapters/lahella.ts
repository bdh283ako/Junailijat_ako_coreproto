import { createHash } from 'node:crypto'
import type { PksCityName } from '@/lib/perhepiiri/pksAreas'
import {
  buildCanonicalTags,
  classifyCanonicalAgeLabels,
  classifyPricing,
  classifyRegistrationStatus,
  defaultPriceText,
  isRecord,
  parseTimestampMs,
  pricingStatusToIsFree,
  stripHtml,
  toIsoTimestamp,
} from '../classification'
import {
  detectPksMunicipalityFromText,
  normalizeKainuuMunicipality,
  normalizeSupportedMunicipality,
  normalizeVenue,
  validatePksCoordinates,
} from '../geo/venueNormalizer'
import type {
  CanonicalEvent,
  ClassificationMethod,
  ContentCategory,
  FeedAdapterResult,
} from '../types'

export const LAHELLA_ACTIVITIES_URL =
  'https://www.lahella.fi/v1/integration/activities/'
export const LAHELLA_PUBLIC_SITE_URL = 'https://www.lahella.fi/'

/**
 * Returns the canonical public Lähellä.fi activity page URL for attribution links.
 */
export function buildLahellaActivityUrl(sourceId: string): string {
  return `https://www.lahella.fi/fi-FI/activities/${encodeURIComponent(sourceId.trim())}/`
}
export const LAHELLA_PKS_REGIONS = [
  'city/FI/Helsinki',
  'city/FI/Espoo',
  'city/FI/Vantaa',
  'city/FI/Kauniainen',
] as const
export const LAHELLA_KAJAANI_REGIONS = [
  'city/FI/Kajaani',
  'city/FI/Sotkamo',
  'city/FI/Paltamo',
  'city/FI/Kuhmo',
  'city/FI/Suomussalmi',
  'city/FI/Hyrynsalmi',
  'city/FI/Puolanka',
  'city/FI/Ristijärvi',
] as const
export const LAHELLA_ALL_REGIONS = [
  ...LAHELLA_PKS_REGIONS,
  ...LAHELLA_KAJAANI_REGIONS,
] as const
export const LAHELLA_DEFAULT_TIMEOUT_MS = 4500
export const LAHELLA_DEFAULT_LIMIT = 100
export const LAHELLA_DEFAULT_MAX_PAGES_PER_REGION = 6

export interface LahellaAdapterOptions {
  baseUrl?: string
  /** Server-side region filters (`region=city/FI/<Municipality>`). Defaults to all 4 PKS cities. */
  regions?: readonly string[]
  /** If true (default), requests physical place channels (`channel=type/place`) from Lähellä.fi. */
  physicalPlacesOnly?: boolean
  /** Page size via Lähellä.fi's `limit` parameter (max 100). */
  limit?: number
  /** Safety cap on `skip` pagination iterations per region. */
  maxPagesPerRegion?: number
  timeoutMs?: number
  /** Reference timestamp used to filter upcoming events and evaluate recurrence.end. */
  now?: Date
  fetchImpl?: typeof fetch
}

interface LahellaPagePayload {
  hasMore?: boolean
  items?: unknown[]
}

interface ResolvedLahellaSchedule {
  startTime: string
  endTime: string | null
  recurrenceEnd: string | null
  channel: Record<string, unknown> | null
}

export interface DeterministicLahellaClassification {
  include: boolean
  category: ContentCategory
  tags: string[]
  method: ClassificationMethod
  reason: string
  needsGenAiClassification: boolean
}

const SUICIDE_OR_BEREAVED_PATTERN =
  /itsemurh|itsetuho|sururyhm|läheisensä menettän|menetyks|surun keskell/i

const YOUTH_MENTAL_OR_FAMILY_CRISIS_PATTERN =
  /kriisi(?:majoitus|keskus|apu|puhelin|tuki|tilan|työ)?|turvatalo|turvakoti|tilapäinen majoitus|päivystävä tuki|mielentervey|keskusteluapu|perheväkivalt|lähisuhdeväkivalt|eroperhe|yhden vanhemman|vanhemmuuden tuki|lapsiperheiden tuki|vamos\b|ahdistu|masennu|uupumu/i

const ADULT_ONLY_EXCLUDED_SUPPORT_THEMES = new Set([
  'tt_paihteettomyys_riippuvuudet',
  'tt_talous_velka',
  'tt_sairaudet',
  'tt_asuminen',
])

const ADULT_CLINICAL_OR_SUBSTANCE_PATTERN =
  /elokolo|päihdekuntoutu|peliongelm|rahapela|velkaneuvon|velkaongelm|parkinson|syöpä(?:potila|järjestö|yhdisty)|dementia|muistisaira|omaishoit|asunnottom|rikosuhr|fibromyalgia|reumayhdisty/i

const CLEAR_FAMILY_EVENT_OR_CLUB_PATTERN =
  /perhekahvil|muskari|satutuokio|satuhetki|leikkipuisto|leikkikerho|askartelu|kokkauskerho|tiedekerho|taidepaja|leivontakerho|legoryhm|paritanssi|luovaa tanssia|jalkapallo|äitien ja tyttärien|lastenhoito|perhekerho|vauvakerho|taapero|nuorisotila|kesäleiri|päiväleiri/i

function isPhysicalPlaceChannel(channel: Record<string, unknown>): boolean {
  const types = Array.isArray(channel.type)
    ? channel.type.map((v) => String(v).toLowerCase())
    : []
  if (types.some((t) => t === 'place' || t === 'type/place')) return true
  const address = isRecord(channel.address) ? channel.address : null
  if (typeof address?.street === 'string' && address.street.trim() !== '') return true
  const map = isRecord(channel.map) ? channel.map : null
  const center = map && isRecord(map.center) ? map.center : null
  if (Array.isArray(center?.coordinates) && center.coordinates.length >= 2) return true
  return false
}

function selectPreferredChannel(
  channels: Record<string, unknown>[],
  scheduleChannel: Record<string, unknown> | null,
): Record<string, unknown> | null {
  if (scheduleChannel && isPhysicalPlaceChannel(scheduleChannel)) {
    return scheduleChannel
  }
  const physical = channels.find(isPhysicalPlaceChannel)
  if (physical) return physical
  return scheduleChannel ?? channels[0] ?? null
}

function buildContentHash(parts: {
  title: string
  description: string
  themes: string[]
  ageGroup: string
  activityType: string
}): string {
  const canonical = JSON.stringify({
    title: parts.title.trim().toLowerCase(),
    description: parts.description.trim().toLowerCase(),
    themes: [...parts.themes].sort(),
    ageGroup: parts.ageGroup.trim().toLowerCase(),
    activityType: parts.activityType.trim().toLowerCase(),
  })
  return createHash('sha256').update(canonical).digest('hex')
}

/**
 * Phase 2 deterministic pre-filter & fallback classifier for Lähellä.fi activities.
 *
 * Business rules:
 * - Always keep suicide prevention / bereaved-by-suicide peer support / youth mental health
 *   and family crisis support in `'tuki-ja-mielenterveys'`.
 * - Always reject adult-only or elderly-only services with no child/youth/family target group.
 * - Classify clear family/hobby activities into `'perhe-ja-harrastus'`.
 * - Flag ambiguous `type === 'support'` (or uncertain `voluntary`) candidates with
 *   `needsGenAiClassification: true` for Phase 3 GenAI classification during sync.
 */
export function classifyLahellaDeterministically(
  item: Record<string, unknown>,
): DeterministicLahellaClassification | null {
  const traits = isRecord(item.traits) ? item.traits : {}
  const activityType =
    typeof traits.type === 'string' ? traits.type.toLowerCase() : ''
  const demographics = Array.isArray(traits.demographic)
    ? traits.demographic.map(String)
    : []
  const themes = Array.isArray(traits.theme) ? traits.theme.map(String) : []
  const childAgeRanges = demographics.filter((value) =>
    /ageGroup\/(?:range:(?:0-1|2-6|4-6|7-12|13-18)|baby|child|schoolAge|young)/.test(
      value,
    ),
  )

  const translations = isRecord(traits.translations) ? traits.translations : null
  const fiTranslation =
    translations && isRecord(translations.fi) ? translations.fi : null

  const name = stripHtml(
    typeof traits.name === 'string'
      ? traits.name
      : typeof fiTranslation?.name === 'string'
        ? fiTranslation.name
        : '',
  )
  const summary = stripHtml(
    typeof traits.summary === 'string' ? traits.summary : '',
  )
  const description = stripHtml(
    typeof traits.description === 'string' ? traits.description : '',
  )

  const channels = Array.isArray(traits.channels) ? traits.channels : []
  const channelText = channels
    .filter(isRecord)
    .flatMap((channel) =>
      Object.values(channel)
        .filter((value): value is string => typeof value === 'string')
        .map(stripHtml),
    )
    .join(' ')

  const combined = `${name} ${summary} ${description} ${channelText}`.toLowerCase()

  const familyTextSignal =
    /\b(perhe|perheet|lapsi|lapset|lapsiperhe|nuori|nuoret|vauva|vauvat|taaper|perhekahvil|kerho|eskari|päiväkoti|koulu|leikkik|muskari|satutuokio|vanhemm|äiti|äidit|isä|isät|viikkotoimin)\b/.test(
      combined,
    )
  const familyThemesSignal =
    themes.includes('vt_lapset_perheet') ||
    themes.includes('tt_kaverit_ihmissuhteet') ||
    themes.includes('tt_nuorisotyo') ||
    themes.includes('a0009') ||
    themes.includes('a0008')

  const hasYouthOrFamilyAudience =
    childAgeRanges.length > 0 || familyTextSignal || familyThemesSignal

  // 1. MUST KEEP in `tuki-ja-mielenterveys`: suicide prevention & bereaved peer support
  if (SUICIDE_OR_BEREAVED_PATTERN.test(combined)) {
    return {
      include: true,
      category: 'tuki-ja-mielenterveys',
      tags: ['mielenterveys', 'itsemurhaehkaisy', 'vertaistuki'],
      method: 'deterministic',
      reason: 'Itsemurhaehkäisy, surutyö tai läheisten vertaistuki',
      needsGenAiClassification: false,
    }
  }

  // 2. MUST REJECT: adult-only / elderly-only services without child/youth/family target group
  const explicitOlderOnly =
    (themes.includes('vt_ikaihmiset') ||
      demographics.some((v) => /ageGroup\/range:65-99/.test(v))) &&
    !hasYouthOrFamilyAudience
  if (explicitOlderOnly || !hasYouthOrFamilyAudience) {
    return null
  }

  // Reject adult clinical/substance/gambling services even if age range is broad (e.g. 0-99)
  // when there is no explicit family/child/youth crisis framing.
  const isAdultClinicalService =
    activityType === 'support' &&
    (ADULT_CLINICAL_OR_SUBSTANCE_PATTERN.test(combined) ||
      (themes.some((t) => ADULT_ONLY_EXCLUDED_SUPPORT_THEMES.has(t)) &&
        !familyThemesSignal &&
        childAgeRanges.length === 0))
  if (isAdultClinicalService && !YOUTH_MENTAL_OR_FAMILY_CRISIS_PATTERN.test(combined)) {
    return null
  }

  // 3. MUST KEEP in `tuki-ja-mielenterveys`: youth mental health & family crisis/support
  if (YOUTH_MENTAL_OR_FAMILY_CRISIS_PATTERN.test(combined)) {
    const supportTags = ['tuki']
    if (/mielentervey|ahdistu|masennu|uupumu|keskusteluapu/.test(combined)) {
      supportTags.push('mielenterveys')
    }
    if (/kriisi|turvatalo|turvakoti|majoitus|väkivalt/.test(combined)) {
      supportTags.push('kriisituki')
    }
    if (/nuor|vamos/.test(combined)) {
      supportTags.push('nuoret')
    }
    if (/perhe|vanhemm|lapsi/.test(combined)) {
      supportTags.push('perheet')
    }
    return {
      include: true,
      category: 'tuki-ja-mielenterveys',
      tags: Array.from(new Set(supportTags)),
      method: 'deterministic',
      reason: 'Nuorten mielenterveystyö tai lapsiperheiden kriisi- ja tukipalvelu',
      needsGenAiClassification: false,
    }
  }

  // 4. Clear family / hobby activities (`type === 'hobby'`) -> `perhe-ja-harrastus`
  if (activityType === 'hobby') {
    return {
      include: true,
      category: 'perhe-ja-harrastus',
      tags: ['harrastus', 'perheet'],
      method: 'deterministic',
      reason: 'Selkeä lapsiperheiden tai nuorten harrastustoiminta (type=hobby)',
      needsGenAiClassification: false,
    }
  }

  // 5. Clear family clubs / cafes / kids' activities even under support/voluntary
  if (CLEAR_FAMILY_EVENT_OR_CLUB_PATTERN.test(combined)) {
    return {
      include: true,
      category: 'perhe-ja-harrastus',
      tags: ['perheet', 'kohtaamispaikka'],
      method: 'deterministic',
      reason: 'Selkeä lapsiperheiden kerho, tapahtuma tai avoin kohtaamispaikka',
      needsGenAiClassification: false,
    }
  }

  // 6. Gray-area `type === 'support'` or `type === 'voluntary'` -> send to Phase 3 GenAI classifier
  const defaultCategory: ContentCategory =
    activityType === 'support' &&
    (themes.includes('tt_mielen_hyvinvointi') ||
      themes.includes('tt_kaverit_ihmissuhteet') ||
      /vertaistuk|ohjaus|neuvon|tuki|hyvinvointi/.test(combined))
      ? 'tuki-ja-mielenterveys'
      : 'perhe-ja-harrastus'

  return {
    include: true,
    category: defaultCategory,
    tags:
      defaultCategory === 'tuki-ja-mielenterveys'
        ? ['tuki', 'perheet']
        : ['perheet', 'yhteiso'],
    method: 'deterministic',
    reason:
      defaultCategory === 'tuki-ja-mielenterveys'
        ? 'Harmaan alueen tukipalvelu (ensisijaisesti tuki ja mielenterveys)'
        : 'Harmaan alueen perhe-/yhteisötoiminta (ensisijaisesti perhe ja harrastus)',
    needsGenAiClassification: true,
  }
}

function resolveLahellaSupportedMunicipality(
  traits: Record<string, unknown>,
  preferredChannel: Record<string, unknown> | null,
): string | null {
  const allChannels = [
    ...(preferredChannel ? [preferredChannel] : []),
    ...(Array.isArray(traits.channels) ? traits.channels.filter(isRecord) : []),
  ]

  for (const channel of allChannels) {
    const address = isRecord(channel.address) ? channel.address : null
    const addressCity = normalizeSupportedMunicipality(address?.city)
    if (addressCity) return addressCity

    const map = isRecord(channel.map) ? channel.map : null
    const center = map && isRecord(map.center) ? map.center : null
    const coords = Array.isArray(center?.coordinates) ? center.coordinates : null
    if (coords && coords.length >= 2) {
      const lon = Number(coords[0])
      const lat = Number(coords[1])
      const validation = validatePksCoordinates(lat, lon)
      if (validation.valid && validation.nearestArea) {
        return validation.nearestArea.city
      }
    }
  }

  const regionValues = [
    ...(Array.isArray(traits.municipality) ? traits.municipality : []),
    ...(Array.isArray(traits.region) ? traits.region : []),
  ]
  for (const value of regionValues) {
    const city = normalizeSupportedMunicipality(String(value))
    if (city) return city
  }

  const textParts = [
    typeof traits.name === 'string' ? traits.name : '',
    typeof traits.summary === 'string' ? traits.summary : '',
    typeof traits.description === 'string' ? traits.description : '',
    ...allChannels.flatMap((channel) => [
      typeof channel.name === 'string' ? channel.name : '',
      typeof channel.summary === 'string' ? channel.summary : '',
      typeof channel.description === 'string' ? channel.description : '',
    ]),
  ]

  const joined = textParts.join(' ')
  return (
    detectPksMunicipalityFromText(joined).municipality ??
    normalizeKainuuMunicipality(joined)
  )
}

/**
 * Resolves the next upcoming or currently active schedule slot for a Lähellä.fi activity.
 */
export function resolveUpcomingLahellaSchedule(
  traits: Record<string, unknown>,
  nowMs: number,
): ResolvedLahellaSchedule | null {
  const channels = Array.isArray(traits.channels)
    ? traits.channels.filter(isRecord)
    : []

  let sawAnyExplicitEvent = false

  interface CandidateSlot {
    startMs: number
    endMs: number | null
    recurrenceEndMs: number | null
    effectiveEndMs: number
    channel: Record<string, unknown>
  }

  const upcomingCandidates: CandidateSlot[] = []

  for (const channel of channels) {
    const channelEvents = Array.isArray(channel.events) ? channel.events : []
    for (const rawEvent of channelEvents) {
      if (!isRecord(rawEvent)) continue
      const startMs = parseTimestampMs(rawEvent.start)
      if (startMs === null) continue

      sawAnyExplicitEvent = true
      const endMs = parseTimestampMs(rawEvent.end)
      const recurrence = isRecord(rawEvent.recurrence) ? rawEvent.recurrence : null
      const recurrenceEndMs = recurrence ? parseTimestampMs(recurrence.end) : null

      const effectiveEndMs = Math.max(
        startMs,
        endMs ?? Number.NEGATIVE_INFINITY,
        recurrenceEndMs ?? Number.NEGATIVE_INFINITY,
      )

      if (effectiveEndMs >= nowMs) {
        upcomingCandidates.push({
          startMs,
          endMs,
          recurrenceEndMs,
          effectiveEndMs,
          channel,
        })
      }
    }
  }

  if (upcomingCandidates.length > 0) {
    const futureStarts = upcomingCandidates.filter((slot) => slot.startMs >= nowMs)
    const pool = futureStarts.length > 0 ? futureStarts : upcomingCandidates
    pool.sort((a, b) => a.startMs - b.startMs)
    const chosen = pool[0]

    return {
      startTime: new Date(chosen.startMs).toISOString(),
      endTime: chosen.endMs !== null ? new Date(chosen.endMs).toISOString() : null,
      recurrenceEnd:
        chosen.recurrenceEndMs !== null
          ? new Date(chosen.recurrenceEndMs).toISOString()
          : null,
      channel: chosen.channel,
    }
  }

  if (sawAnyExplicitEvent) {
    return null
  }

  const visibility = isRecord(traits.visibility) ? traits.visibility : null
  const visStartMs = visibility ? parseTimestampMs(visibility.start) : null
  const visEndMs = visibility ? parseTimestampMs(visibility.end) : null

  if (visEndMs !== null && visEndMs < nowMs) {
    return null
  }

  if (visStartMs !== null) {
    return {
      startTime: new Date(visStartMs).toISOString(),
      endTime: null,
      recurrenceEnd: visEndMs !== null ? new Date(visEndMs).toISOString() : null,
      channel: channels[0] ?? null,
    }
  }

  return null
}

/**
 * Pure mapper converting a single Lähellä.fi activity record into a CanonicalEvent.
 * Applies deterministic geo validation, temporal recurrence checks, and Phase 2
 * semantic categorization (flagging gray-area support items for Phase 3 GenAI).
 */
export function normalizeLahellaActivity(
  item: Record<string, unknown>,
  nowMs: number = Date.now(),
): CanonicalEvent | null {
  const key =
    typeof item._key === 'string'
      ? item._key.trim()
      : String(item._key ?? '').trim()
  if (!key) return null

  const preClassification = classifyLahellaDeterministically(item)
  if (!preClassification || !preClassification.include) return null

  const traits = isRecord(item.traits) ? item.traits : {}
  const translations = isRecord(traits.translations) ? traits.translations : null
  const fiTranslation =
    translations && isRecord(translations.fi) ? translations.fi : null

  const title = stripHtml(
    typeof traits.name === 'string'
      ? traits.name
      : typeof fiTranslation?.name === 'string'
        ? fiTranslation.name
        : '',
  )
  if (!title) return null

  const schedule = resolveUpcomingLahellaSchedule(traits, nowMs)
  if (!schedule) return null

  const channels = Array.isArray(traits.channels)
    ? traits.channels.filter(isRecord)
    : []
  const selectedChannel = selectPreferredChannel(channels, schedule.channel)

  const resolvedMunicipality = resolveLahellaSupportedMunicipality(
    traits,
    selectedChannel,
  )
  if (!resolvedMunicipality) return null

  const descriptionRaw =
    typeof traits.description === 'string'
      ? traits.description
      : typeof fiTranslation?.description === 'string'
        ? fiTranslation.description
        : typeof traits.summary === 'string'
          ? traits.summary
          : typeof fiTranslation?.summary === 'string'
            ? fiTranslation.summary
            : ''
  const description = stripHtml(descriptionRaw) || null

  const channelAddress =
    selectedChannel && isRecord(selectedChannel.address)
      ? selectedChannel.address
      : null
  const channelMap =
    selectedChannel && isRecord(selectedChannel.map) ? selectedChannel.map : null
  const mapCenter =
    channelMap && isRecord(channelMap.center) ? channelMap.center : null
  const geoJsonCoordinates = Array.isArray(mapCenter?.coordinates)
    ? mapCenter.coordinates
    : undefined

  const rawAddressCity =
    typeof channelAddress?.city === 'string' ? channelAddress.city : null
  const normalizedAddressCity = normalizeSupportedMunicipality(rawAddressCity)

  const channelKey =
    selectedChannel && typeof selectedChannel._key === 'string'
      ? selectedChannel._key.trim()
      : null

  const venue = normalizeVenue({
    name:
      typeof selectedChannel?.name === 'string' && selectedChannel.name.trim()
        ? selectedChannel.name
        : `${resolvedMunicipality} lapsiperhepalvelut`,
    streetAddress:
      typeof channelAddress?.street === 'string' ? channelAddress.street : null,
    postalCode:
      typeof channelAddress?.postalCode === 'string'
        ? channelAddress.postalCode
        : typeof channelAddress?.zip === 'string'
          ? channelAddress.zip
          : null,
    municipality: normalizedAddressCity ?? resolvedMunicipality,
    geoJsonCoordinates,
    sourceRef: channelKey ? `lahella:channel:${channelKey}` : `lahella:${key}`,
  })

  const demographics = Array.isArray(traits.demographic)
    ? traits.demographic.map(String)
    : []
  const themes = Array.isArray(traits.theme) ? traits.theme.map(String) : []
  const formats = Array.isArray(traits.format) ? traits.format.map(String) : []
  const activityType = typeof traits.type === 'string' ? traits.type : ''

  const pricingStatus = classifyPricing([traits.pricing, traits.price])
  const ageGroups = classifyCanonicalAgeLabels({
    ageValues: [demographics],
    contextText: `${title} ${description ?? ''}`,
  })
  const ageGroup = ageGroups.join(', ')

  const tags = Array.from(
    new Set([
      'lahella-fi',
      ...buildCanonicalTags({
        title,
        description: description ?? '',
        ageLabels: ageGroups,
        ageValues: [demographics],
        classificationData: [themes, formats, demographics],
        pricingStatus,
      }),
    ]),
  )

  const lahellaPublicUrl = buildLahellaActivityUrl(key)
  const url =
    typeof selectedChannel?.www === 'string' && selectedChannel.www.trim()
      ? selectedChannel.www.trim()
      : typeof traits.registrationUrl === 'string' && traits.registrationUrl.trim()
        ? traits.registrationUrl.trim()
        : lahellaPublicUrl

  const organizerName =
    typeof traits.organizationName === 'string' && traits.organizationName.trim()
      ? stripHtml(traits.organizationName)
      : null

  const classificationHash = buildContentHash({
    title,
    description: description ?? '',
    themes,
    ageGroup,
    activityType,
  })

  return {
    id: `lahella-${key}`,
    sourceId: key,
    source: 'lahella',
    title,
    description,
    startTime: schedule.startTime,
    endTime: schedule.endTime,
    recurrenceEnd: schedule.recurrenceEnd,
    ageGroup,
    ageGroups,
    isFree: pricingStatusToIsFree(pricingStatus),
    pricingStatus,
    priceText: defaultPriceText(pricingStatus),
    registrationStatus: classifyRegistrationStatus({
      title,
      description,
      extraText: formats.join(' '),
      hasRegistrationUrl: Boolean(
        typeof traits.registrationUrl === 'string' && traits.registrationUrl.trim(),
      ),
    }),
    url,
    organizerName,
    organizerUrl: null,
    language: 'fi',
    tags,
    contentCategory: preClassification.category,
    classificationTags: preClassification.tags,
    classificationMethod: preClassification.method,
    classificationReason: preClassification.reason,
    classificationHash,
    needsGenAiClassification: preClassification.needsGenAiClassification,
    venue,
  }
}

async function fetchRegionActivities(
  region: string,
  options: {
    baseUrl: string
    physicalPlacesOnly: boolean
    limit: number
    maxPagesPerRegion: number
    timeoutMs: number
    fetchImpl: typeof fetch
  },
): Promise<{
  items: Record<string, unknown>[]
  rawCount: number
  error?: string
}> {
  const items: Record<string, unknown>[] = []
  const seenRegionKeys = new Set<string>()
  let rawCount = 0
  let error: string | undefined

  try {
    let skip = 0
    for (let pageIndex = 0; pageIndex < options.maxPagesPerRegion; pageIndex += 1) {
      const url = new URL(options.baseUrl)
      url.searchParams.set('region', region)
      if (options.physicalPlacesOnly) {
        url.searchParams.set('channel', 'type/place')
      }
      url.searchParams.set('limit', String(options.limit))
      url.searchParams.set('skip', String(skip))

      const res = await options.fetchImpl(url.toString(), {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(options.timeoutMs),
      })

      if (!res.ok) {
        error = `${region}:HTTP_${res.status}`
        break
      }

      const payload = (await res.json()) as LahellaPagePayload
      const pageItems = Array.isArray(payload.items) ? payload.items : []
      rawCount += pageItems.length

      let addedThisPage = 0
      for (const rawItem of pageItems) {
        if (!isRecord(rawItem)) continue
        const key = String(rawItem._key ?? '').trim()
        if (key && !seenRegionKeys.has(key)) {
          seenRegionKeys.add(key)
          items.push(rawItem)
          addedThisPage += 1
        }
      }

      if (payload.hasMore !== true || pageItems.length === 0 || addedThisPage === 0) {
        break
      }
      skip += pageItems.length
    }
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'TimeoutError'
        ? 'FETCH_TIMEOUT'
        : err instanceof Error
          ? err.message
          : 'FETCH_FAILED'
    error = `${region}:${message}`
  }

  return { items, rawCount, ...(error ? { error } : {}) }
}

/**
 * Standalone Lähellä.fi feed adapter returning a FeedAdapterResult.
 */
export async function fetchLahellaEvents(
  options: LahellaAdapterOptions = {},
): Promise<FeedAdapterResult> {
  const startedAt = Date.now()
  const baseUrl = options.baseUrl ?? LAHELLA_ACTIVITIES_URL
  const regions = options.regions ?? LAHELLA_ALL_REGIONS
  const physicalPlacesOnly = options.physicalPlacesOnly ?? true
  const limit = Math.max(1, Math.min(100, options.limit ?? LAHELLA_DEFAULT_LIMIT))
  const maxPagesPerRegion =
    options.maxPagesPerRegion ?? LAHELLA_DEFAULT_MAX_PAGES_PER_REGION
  const timeoutMs = options.timeoutMs ?? LAHELLA_DEFAULT_TIMEOUT_MS
  const nowMs = options.now?.getTime() ?? startedAt
  const fetchImpl = options.fetchImpl ?? fetch

  const regionResults = await Promise.all(
    regions.map((region) =>
      fetchRegionActivities(region, {
        baseUrl,
        physicalPlacesOnly,
        limit,
        maxPagesPerRegion,
        timeoutMs,
        fetchImpl,
      }),
    ),
  )

  let rawCount = 0
  const errors: string[] = []
  const rawItemsByKey = new Map<string, Record<string, unknown>>()

  for (const res of regionResults) {
    rawCount += res.rawCount
    if (res.error) errors.push(res.error)
    for (const item of res.items) {
      const key = String(item._key ?? '').trim()
      if (key && !rawItemsByKey.has(key)) {
        rawItemsByKey.set(key, item)
      }
    }
  }

  const events: CanonicalEvent[] = []
  for (const rawItem of rawItemsByKey.values()) {
    const normalized = normalizeLahellaActivity(rawItem, nowMs)
    if (normalized) {
      events.push(normalized)
    }
  }

  events.sort((a, b) => a.startTime.localeCompare(b.startTime))

  const fetchedAt = toIsoTimestamp(Date.now()) ?? new Date().toISOString()

  return {
    source: 'lahella',
    events,
    fetchedAt,
    rawCount,
    filteredCount: events.length,
    durationMs: Date.now() - startedAt,
    ...(errors.length > 0 ? { error: errors.join('; ') } : {}),
  }
}
