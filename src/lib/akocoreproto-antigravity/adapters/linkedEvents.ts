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
  pickLocalizedText,
  pricingStatusToIsFree,
  stripHtml,
  toIsoTimestamp,
} from '../classification'
import { normalizeVenue } from '../geo/venueNormalizer'
import type { CanonicalEvent, ContentCategory, FeedAdapterResult } from '../types'

// YSO-asiasanat Linked Eventsissä: lapset (p4354), perheet (p13050), vauvat (p11185), leikki-ikäiset (p20513)
export const LINKED_EVENTS_FAMILY_YSO_KEYWORDS =
  'yso:p4354,yso:p13050,yso:p11185,yso:p20513'
export const LINKED_EVENTS_BASE_URL = 'https://api.hel.fi/linkedevents/v1/event/'
export const LINKED_EVENTS_DEFAULT_TIMEOUT_MS = 3860

export interface LinkedEventsEndpointConfig {
  readonly key: 'helsinki' | 'espoo' | 'vantaa'
  readonly city: PksCityName
  readonly sourceTag: string
  readonly division: string
  readonly baseUrl: string
  readonly defaultPageSize: number
}

export const LINKED_EVENTS_ENDPOINTS: readonly LinkedEventsEndpointConfig[] = [
  {
    key: 'helsinki',
    city: 'Helsinki',
    sourceTag: 'linked-events-helsinki',
    division: 'kunta:helsinki',
    baseUrl: LINKED_EVENTS_BASE_URL,
    defaultPageSize: 25,
  },
  {
    key: 'espoo',
    city: 'Espoo',
    sourceTag: 'linked-events-espoo',
    division: 'kunta:espoo',
    baseUrl: LINKED_EVENTS_BASE_URL,
    defaultPageSize: 25,
  },
  {
    key: 'vantaa',
    city: 'Vantaa',
    sourceTag: 'linked-events-vantaa',
    division: 'kunta:vantaa',
    baseUrl: LINKED_EVENTS_BASE_URL,
    defaultPageSize: 25,
  },
] as const

export interface LinkedEventsAdapterOptions {
  /** Which municipality endpoints to query (defaults to Helsinki, Espoo, Vantaa). */
  endpoints?: readonly LinkedEventsEndpointConfig[]
  /** If true, fetches raw unfiltered events without YSO family keyword filter or super_event_type=none. */
  rawUnfiltered?: boolean
  /** If true (default), falls back to unfiltered municipal events when family-keyword rows < pageSize. */
  includeGeneralFallback?: boolean
  page?: number
  pageSize?: number
  timeoutMs?: number
  /** Reference timestamp for upcoming-event filtering (defaults to current time). */
  now?: Date
  fetchImpl?: typeof fetch
}

interface LinkedEventsPayload {
  meta?: { count?: number; next?: string | null }
  data?: unknown[]
}

function extractOfferPricing(row: Record<string, unknown>): {
  pricingStatus: 'free' | 'paid' | 'unknown'
  isFree: boolean | null
  priceText: string | null
  offerUrl: string | null
} {
  const offers = Array.isArray(row.offers) ? row.offers : []
  const firstOffer = offers.find(isRecord)
  const explicitFree =
    typeof firstOffer?.is_free === 'boolean' ? firstOffer.is_free : undefined
  const pricingStatus = classifyPricing(
    [firstOffer, firstOffer?.price, row.price, row.priceCurrency],
    explicitFree,
  )
  const rawPriceText = pickLocalizedText(firstOffer?.price)
  const priceText =
    pricingStatus === 'paid' && rawPriceText && /[\d€]|\beur\b/i.test(rawPriceText)
      ? stripHtml(rawPriceText)
      : defaultPriceText(pricingStatus)
  const offerUrl = pickLocalizedText(firstOffer?.info_url) || null

  return {
    pricingStatus,
    isFree: pricingStatusToIsFree(pricingStatus),
    priceText,
    offerUrl,
  }
}

/**
 * Pure mapper converting a single Linked Events API row into a CanonicalEvent.
 * Returns null if required fields (id, title, valid upcoming startTime) are missing.
 */
export function normalizeLinkedEventRow(
  row: Record<string, unknown>,
  config: Pick<LinkedEventsEndpointConfig, 'city' | 'sourceTag'>,
  nowMs: number = Date.now(),
): CanonicalEvent | null {
  const rawId = typeof row.id === 'string' ? row.id.trim() : String(row.id ?? '').trim()
  if (!rawId) return null

  const title = stripHtml(pickLocalizedText(row.name))
  if (!title) return null

  const startMs = parseTimestampMs(row.start_time)
  if (startMs === null) return null
  const startTime = new Date(startMs).toISOString()

  const endMs = parseTimestampMs(row.end_time)
  const endTime = endMs !== null ? new Date(endMs).toISOString() : null

  const effectiveEndMs = endMs ?? startMs
  if (effectiveEndMs < nowMs) return null

  const recurrenceEnd =
    row.super_event_type === 'recurring' && endTime ? endTime : null

  const rawDesc =
    pickLocalizedText(row.short_description) || pickLocalizedText(row.description)
  const cleanedDesc = stripHtml(rawDesc)
  const description = cleanedDesc ? cleanedDesc.slice(0, 1000) : null

  const loc = isRecord(row.location) ? row.location : {}
  const position = isRecord(loc.position) ? loc.position : null
  const geoJsonCoordinates = Array.isArray(position?.coordinates)
    ? position.coordinates
    : undefined

  const sourceRef =
    typeof loc.id === 'string' && loc.id.trim()
      ? loc.id.trim()
      : typeof loc['@id'] === 'string' && loc['@id'].trim()
        ? loc['@id'].trim()
        : null

  const venue = normalizeVenue({
    name: pickLocalizedText(loc.name) || config.city,
    streetAddress: pickLocalizedText(loc.street_address) || null,
    postalCode: typeof loc.postal_code === 'string' ? loc.postal_code : null,
    municipality: pickLocalizedText(loc.address_locality) || config.city,
    geoJsonCoordinates,
    sourceRef,
  })

  const minAge = typeof row.audience_min_age === 'number' ? row.audience_min_age : null
  const maxAge = typeof row.audience_max_age === 'number' ? row.audience_max_age : null
  const ageGroups = classifyCanonicalAgeLabels({
    ageValues: [
      row.audience,
      row.ageRange,
      row.age_range,
      row.typicalAgeRange,
      row.keywords,
    ],
    contextText: `${title} ${description ?? ''}`,
    minAge,
    maxAge,
  })

  const pricing = extractOfferPricing(row)
  const helsinkiFallbackUrl =
    config.city === 'Helsinki' && rawId
      ? `https://tapahtumat.hel.fi/fi/events/${encodeURIComponent(rawId)}`
      : null
  const infoUrl = pickLocalizedText(row.info_url) || pricing.offerUrl || helsinkiFallbackUrl
  const organizerName = pickLocalizedText(row.provider) || null

  const canonicalTags = buildCanonicalTags({
    title,
    description: description ?? '',
    ageLabels: ageGroups,
    ageValues: [minAge, maxAge, row.audience, row.keywords],
    classificationData: [row.keywords, row.audience],
    pricingStatus: pricing.pricingStatus,
  })

  const ageGroup = ageGroups.join(', ')
  const combinedText = `${title} ${description ?? ''}`.toLowerCase()
  const isMentalHealthOrCrisis =
    /itsemurh|itsetuho|sururyhm|kriisiapu|turvatalo|mielentervey/.test(combinedText)
  const contentCategory: ContentCategory = isMentalHealthOrCrisis
    ? 'tuki-ja-mielenterveys'
    : 'perhe-ja-harrastus'
  const classificationTags = isMentalHealthOrCrisis
    ? ['mielenterveys', 'tuki']
    : ['perheet', 'tapahtuma']
  const classificationReason = isMentalHealthOrCrisis
    ? 'Linked Events: mielenterveys- tai kriisitukitapahtuma'
    : 'Kaupungin Linked Events -perhe- ja kulttuuritapahtuma'
  const classificationHash = createHash('sha256')
    .update(
      JSON.stringify({
        title: title.toLowerCase(),
        description: (description ?? '').toLowerCase(),
        themes: canonicalTags,
        ageGroup: ageGroup.toLowerCase(),
        source: 'linked-events',
      }),
    )
    .digest('hex')

  return {
    id: `le-${rawId}`,
    sourceId: rawId,
    source: 'linked-events',
    title,
    description,
    startTime,
    endTime,
    recurrenceEnd,
    ageGroup,
    ageGroups,
    isFree: pricing.isFree,
    pricingStatus: pricing.pricingStatus,
    priceText: pricing.priceText,
    registrationStatus: classifyRegistrationStatus({
      title,
      description,
      hasEnrolmentWindow: Boolean(row.enrolment_start_time || row.enrolment_end_time),
    }),
    url: infoUrl,
    organizerName,
    organizerUrl: null,
    language: 'fi',
    tags: Array.from(new Set(['linked-events', config.sourceTag, ...canonicalTags])),
    contentCategory,
    classificationTags,
    classificationMethod: 'deterministic',
    classificationReason,
    classificationHash,
    needsGenAiClassification: false,
    venue,
  }
}

async function fetchEndpointRows(
  config: LinkedEventsEndpointConfig,
  options: {
    rawUnfiltered: boolean
    includeGeneralFallback: boolean
    page: number
    pageSize: number
    timeoutMs: number
    fetchImpl: typeof fetch
  },
): Promise<{ rows: Record<string, unknown>[]; error?: string }> {
  const buildUrl = (useFamilyKeywords: boolean): string => {
    const url = new URL(config.baseUrl)
    url.searchParams.set('format', 'json')
    url.searchParams.set('include', 'location,keywords')
    url.searchParams.set('start', 'now')
    url.searchParams.set('sort', 'start_time')
    url.searchParams.set('division', config.division)
    url.searchParams.set('page_size', String(options.pageSize))
    if (options.rawUnfiltered) {
      url.searchParams.set('page', String(options.page))
    } else {
      url.searchParams.set('super_event_type', 'none')
      if (useFamilyKeywords) {
        url.searchParams.set('keyword', LINKED_EVENTS_FAMILY_YSO_KEYWORDS)
      }
    }
    return url.toString()
  }

  try {
    const primaryRes = await options.fetchImpl(buildUrl(!options.rawUnfiltered), {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(options.timeoutMs),
    })

    if (!primaryRes.ok) {
      return { rows: [], error: `${config.key}:HTTP_${primaryRes.status}` }
    }

    const primaryPayload = (await primaryRes.json()) as LinkedEventsPayload
    const rows = Array.isArray(primaryPayload.data)
      ? primaryPayload.data.filter(isRecord)
      : []

    if (
      !options.rawUnfiltered &&
      options.includeGeneralFallback &&
      rows.length < options.pageSize
    ) {
      try {
        const fallbackRes = await options.fetchImpl(buildUrl(false), {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          signal: AbortSignal.timeout(options.timeoutMs),
        })
        if (fallbackRes.ok) {
          const fallbackPayload = (await fallbackRes.json()) as LinkedEventsPayload
          const fallbackRows = Array.isArray(fallbackPayload.data)
            ? fallbackPayload.data.filter(isRecord)
            : []
          const seenIds = new Set(rows.map((r) => String(r.id ?? '')))
          for (const candidate of fallbackRows) {
            const candidateId = String(candidate.id ?? '')
            if (candidateId && !seenIds.has(candidateId)) {
              seenIds.add(candidateId)
              rows.push(candidate)
            }
            if (rows.length >= options.pageSize) break
          }
        }
      } catch {
        // Keep primary family-keyword rows if fallback times out.
      }
    }

    return { rows: rows.slice(0, options.pageSize) }
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'TimeoutError'
        ? 'FETCH_TIMEOUT'
        : err instanceof Error
          ? err.message
          : 'FETCH_FAILED'
    return { rows: [], error: `${config.key}:${message}` }
  }
}

/**
 * Standalone Linked Events (Helsinki, Espoo, Vantaa) feed adapter returning a FeedAdapterResult.
 */
export async function fetchLinkedEvents(
  options: LinkedEventsAdapterOptions = {},
): Promise<FeedAdapterResult> {
  const startedAt = Date.now()
  const endpoints = options.endpoints ?? LINKED_EVENTS_ENDPOINTS
  const rawUnfiltered = options.rawUnfiltered === true
  const includeGeneralFallback = options.includeGeneralFallback ?? true
  const page = options.page && options.page >= 1 ? options.page : 1
  const timeoutMs = options.timeoutMs ?? LINKED_EVENTS_DEFAULT_TIMEOUT_MS
  const nowMs = options.now?.getTime() ?? startedAt
  const fetchImpl = options.fetchImpl ?? fetch

  const settled = await Promise.all(
    endpoints.map(async (endpoint) => {
      const pageSize = options.pageSize ?? endpoint.defaultPageSize
      const result = await fetchEndpointRows(endpoint, {
        rawUnfiltered,
        includeGeneralFallback,
        page,
        pageSize,
        timeoutMs,
        fetchImpl,
      })
      return { endpoint, ...result }
    }),
  )

  let rawCount = 0
  const errors: string[] = []
  const dedupedById = new Map<string, CanonicalEvent>()

  for (const entry of settled) {
    rawCount += entry.rows.length
    if (entry.error) errors.push(entry.error)

    for (const row of entry.rows) {
      const normalized = normalizeLinkedEventRow(row, entry.endpoint, nowMs)
      if (!normalized) continue
      if (!dedupedById.has(normalized.id)) {
        dedupedById.set(normalized.id, normalized)
      }
    }
  }

  const events = Array.from(dedupedById.values()).sort((a, b) =>
    a.startTime.localeCompare(b.startTime),
  )

  const fetchedAt = toIsoTimestamp(Date.now()) ?? new Date().toISOString()

  return {
    source: 'linked-events',
    events,
    fetchedAt,
    rawCount,
    filteredCount: events.length,
    durationMs: Date.now() - startedAt,
    ...(errors.length > 0 ? { error: errors.join('; ') } : {}),
  }
}
