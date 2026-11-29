import type { PksCityName } from '@shellproto/pksAreas'
import {
  buildCanonicalTags,
  classifyCanonicalAgeLabels,
  classifyPricing,
  defaultPriceText,
  isRecord,
  parseTimestampMs,
  pricingStatusToIsFree,
  stripHtml,
  toIsoTimestamp,
} from '../classification'
import {
  detectPksMunicipalityFromText,
  normalizePksMunicipality,
  normalizeVenue,
  validatePksCoordinates,
} from '../geo/venueNormalizer'
import type { CanonicalEvent, FeedAdapterResult } from '../types'

export const LAHELLA_ACTIVITIES_URL =
  'https://www.lahella.fi/v1/integration/activities/'
export const LAHELLA_DEFAULT_TIMEOUT_MS = 2413
export const LAHELLA_DEFAULT_PAGE_SIZE = 50
export const LAHELLA_DEFAULT_MAX_PAGES = 5

export interface LahellaAdapterOptions {
  baseUrl?: string
  pageSize?: number
  maxPages?: number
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

function hasFamilySignal(item: Record<string, unknown>): boolean {
  const traits = isRecord(item.traits) ? item.traits : {}
  const demographics = Array.isArray(traits.demographic)
    ? traits.demographic.map(String)
    : []
  const themes = Array.isArray(traits.theme) ? traits.theme.map(String) : []
  const childAgeRanges = demographics.filter((value) =>
    /ageGroup\/range:(0-1|2-6|4-6|7-12|13-18)/.test(value),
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
  const summary = stripHtml(typeof traits.summary === 'string' ? traits.summary : '')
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
    /\b(perhe|perheet|lapsi|lapset|lapsiperhe|nuori|nuoret|vauva|vauvat|taaper|perhekahvil|kerho|eskari|päiväkoti|koulu|leikkik|viikkotoimin)\b/.test(
      combined,
    )
  const themesSignal = themes.includes('vt_lapset_perheet')
  const onlyOlderAdultSignal =
    demographics.some((value) => /ageGroup\/range:65-99/.test(value)) &&
    childAgeRanges.length === 0 &&
    !familyTextSignal &&
    !themesSignal
  const adultOnlySignal =
    /omaishoit|kriisi|sairaus|terveys|aikuisten|kuntoutus|vertais(?:ryhmä|tuki)/.test(
      combined,
    ) &&
    childAgeRanges.length === 0 &&
    !familyTextSignal &&
    !themesSignal
  const explicitOlderSignal =
    themes.includes('vt_ikaihmiset') && !familyTextSignal

  return (
    (childAgeRanges.length > 0 || familyTextSignal || themesSignal) &&
    !onlyOlderAdultSignal &&
    !adultOnlySignal &&
    !explicitOlderSignal
  )
}

function resolveLahellaPksMunicipality(
  traits: Record<string, unknown>,
  preferredChannel: Record<string, unknown> | null,
): PksCityName | null {
  const regionValues = [
    ...(Array.isArray(traits.municipality) ? traits.municipality : []),
    ...(Array.isArray(traits.region) ? traits.region : []),
  ]
  for (const value of regionValues) {
    const city = normalizePksMunicipality(String(value))
    if (city) return city
  }

  const allChannels = [
    ...(preferredChannel ? [preferredChannel] : []),
    ...(Array.isArray(traits.channels) ? traits.channels.filter(isRecord) : []),
  ]

  for (const channel of allChannels) {
    const address = isRecord(channel.address) ? channel.address : null
    const addressCity = normalizePksMunicipality(address?.city)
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

  return detectPksMunicipalityFromText(textParts.join(' ')).municipality
}

/**
 * Resolves the next upcoming or currently active schedule slot for a Lähellä.fi activity.
 *
 * Recurrence rules:
 * - Evaluates `event.recurrence.end` (as well as `event.end` and `event.start`).
 * - A recurring event whose initial `start` is in the past remains active if `recurrence.end >= nowMs`.
 * - If `channel.events[]` is non-empty and ALL entries (including their `recurrence.end`) have ended
 *   before `nowMs`, returns null (do not resurrect ended events from `visibility.start`).
 * - Only when no `channel.events[]` entries exist does it fall back to non-expired `traits.visibility`.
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

      // Only accept events that are still upcoming or actively recurring/ongoing at `nowMs`.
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
    // Prefer the earliest future start (>= nowMs). If all active entries are ongoing/recurring
    // series that started before nowMs, choose the active entry with the earliest startMs.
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

  // If explicit events existed but all of them (and their recurrence.end) are in the past,
  // this activity has no upcoming events.
  if (sawAnyExplicitEvent) {
    return null
  }

  // Fallback for continuous activities without discrete channel.events[]: use visibility window.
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
 * Returns null if the item fails family relevance, PKS geography, or upcoming schedule checks.
 */
export function normalizeLahellaActivity(
  item: Record<string, unknown>,
  nowMs: number = Date.now(),
): CanonicalEvent | null {
  const key = typeof item._key === 'string' ? item._key.trim() : String(item._key ?? '').trim()
  if (!key) return null

  if (!hasFamilySignal(item)) return null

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

  const pksMunicipality = resolveLahellaPksMunicipality(traits, schedule.channel)
  if (!pksMunicipality) return null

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

  const channels = Array.isArray(traits.channels)
    ? traits.channels.filter(isRecord)
    : []
  const selectedChannel = schedule.channel ?? channels[0] ?? null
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
  const normalizedAddressCity = normalizePksMunicipality(rawAddressCity)

  const channelKey =
    selectedChannel && typeof selectedChannel._key === 'string'
      ? selectedChannel._key.trim()
      : null

  const venue = normalizeVenue({
    name:
      typeof selectedChannel?.name === 'string' && selectedChannel.name.trim()
        ? selectedChannel.name
        : `${pksMunicipality} lapsiperhepalvelut`,
    streetAddress:
      typeof channelAddress?.street === 'string' ? channelAddress.street : null,
    postalCode:
      typeof channelAddress?.postalCode === 'string'
        ? channelAddress.postalCode
        : typeof channelAddress?.zip === 'string'
          ? channelAddress.zip
          : null,
    municipality: normalizedAddressCity ?? pksMunicipality,
    geoJsonCoordinates,
    sourceRef: channelKey ? `lahella:channel:${channelKey}` : `lahella:${key}`,
  })

  const demographics = Array.isArray(traits.demographic)
    ? traits.demographic.map(String)
    : []
  const themes = Array.isArray(traits.theme) ? traits.theme.map(String) : []
  const formats = Array.isArray(traits.format) ? traits.format.map(String) : []

  const pricingStatus = classifyPricing([traits.pricing, traits.price])
  const ageGroups = classifyCanonicalAgeLabels({
    ageValues: [demographics],
    contextText: `${title} ${description ?? ''}`,
  })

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

  const url =
    typeof selectedChannel?.www === 'string' && selectedChannel.www.trim()
      ? selectedChannel.www.trim()
      : typeof traits.registrationUrl === 'string' && traits.registrationUrl.trim()
        ? traits.registrationUrl.trim()
        : null

  const organizerName =
    typeof traits.organizationName === 'string' && traits.organizationName.trim()
      ? stripHtml(traits.organizationName)
      : null

  return {
    id: `lahella-${key}`,
    sourceId: key,
    source: 'lahella',
    title,
    description,
    startTime: schedule.startTime,
    endTime: schedule.endTime,
    recurrenceEnd: schedule.recurrenceEnd,
    ageGroup: ageGroups.join(', '),
    ageGroups,
    isFree: pricingStatusToIsFree(pricingStatus),
    pricingStatus,
    priceText: defaultPriceText(pricingStatus),
    url,
    organizerName,
    organizerUrl: null,
    language: 'fi',
    tags,
    venue,
  }
}

/**
 * Standalone Lähellä.fi feed adapter returning a FeedAdapterResult.
 * Accounts for recurring event `recurrence.end` and counts only verified upcoming PKS events
 * in `filteredCount`.
 */
export async function fetchLahellaEvents(
  options: LahellaAdapterOptions = {},
): Promise<FeedAdapterResult> {
  const startedAt = Date.now()
  const baseUrl = options.baseUrl ?? LAHELLA_ACTIVITIES_URL
  const pageSize = options.pageSize ?? LAHELLA_DEFAULT_PAGE_SIZE
  const maxPages = options.maxPages ?? LAHELLA_DEFAULT_MAX_PAGES
  const timeoutMs = options.timeoutMs ?? LAHELLA_DEFAULT_TIMEOUT_MS
  const nowMs = options.now?.getTime() ?? startedAt
  const fetchImpl = options.fetchImpl ?? fetch

  let rawCount = 0
  let error: string | undefined
  const rawItemsByKey = new Map<string, Record<string, unknown>>()

  try {
    for (let page = 1; page <= maxPages; page += 1) {
      const url = new URL(baseUrl)
      url.searchParams.set('pageSize', String(pageSize))
      url.searchParams.set('page', String(page))

      const res = await fetchImpl(url.toString(), {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      })

      if (!res.ok) {
        error = `HTTP_${res.status}`
        break
      }

      const payload = (await res.json()) as LahellaPagePayload
      const items = Array.isArray(payload.items) ? payload.items : []
      rawCount += items.length

      for (const rawItem of items) {
        if (!isRecord(rawItem)) continue
        const key = String(rawItem._key ?? '').trim()
        if (key) rawItemsByKey.set(key, rawItem)
      }

      if (payload.hasMore !== true) break
    }
  } catch (err) {
    error =
      err instanceof Error && err.name === 'TimeoutError'
        ? 'FETCH_TIMEOUT'
        : err instanceof Error
          ? err.message
          : 'FETCH_FAILED'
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
    ...(error ? { error } : {}),
  }
}
