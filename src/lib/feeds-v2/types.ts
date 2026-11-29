import type { PksCityName } from '@shellproto/pksAreas'

export type FeedSourceId = 'linked-events' | 'lahella' | 'kauniainen-web'

export type GeoConfidence = 'exact' | 'municipality-fallback' | 'unverified'

export type PricingStatus = 'free' | 'paid' | 'unknown'

export type PksMunicipality = PksCityName

export interface CanonicalVenue {
  /** Deterministic canonical venue identifier (equals venueKey). */
  id: string
  /** Deterministic deduplication key: normalized municipality + name + streetAddress. */
  venueKey: string
  name: string
  streetAddress: string | null
  postalCode: string | null
  municipality: string | null
  district: string | null
  lat: number | null
  lon: number | null
  geoConfidence: GeoConfidence
  sourceRef: string | null
}

export interface CanonicalEvent {
  /** Globally unique canonical event ID (e.g. "le-<id>", "lahella-<key>"). */
  id: string
  /** Raw upstream identifier within the source system. */
  sourceId: string
  source: FeedSourceId
  title: string
  description: string | null
  /** ISO-8601 start timestamp. */
  startTime: string
  /** ISO-8601 end timestamp of the occurrence, when available. */
  endTime: string | null
  /** ISO-8601 end timestamp of a recurring series (e.g. Lähellä.fi recurrence.end). */
  recurrenceEnd: string | null
  /** Comma-joined canonical age group label for display/filtering. */
  ageGroup: string
  /** Canonical age filter labels matched for this event. */
  ageGroups: string[]
  /** true = free, false = paid, null = unknown. */
  isFree: boolean | null
  pricingStatus: PricingStatus
  priceText: string | null
  url: string | null
  organizerName: string | null
  organizerUrl: string | null
  language: string
  tags: string[]
  venue: CanonicalVenue
}

export interface FeedAdapterResult {
  source: FeedSourceId
  events: CanonicalEvent[]
  /** ISO-8601 timestamp when the fetch completed. */
  fetchedAt: string
  /** Total raw upstream items fetched before filtering/deduplication. */
  rawCount: number
  /** Count of valid, upcoming canonical events emitted in `events`. */
  filteredCount: number
  /** Total wall-clock duration of the adapter run in milliseconds. */
  durationMs: number
  /** Present if the upstream fetch failed partially or completely. */
  error?: string
}
