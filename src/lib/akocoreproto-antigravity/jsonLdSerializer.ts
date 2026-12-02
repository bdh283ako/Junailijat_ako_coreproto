import { CANONICAL_AGE_FILTERS } from '@/lib/perhepiiri/eventTaxonomy'
import type { CanonicalEvent, CanonicalVenue } from './types'

export interface EventPulsePostalAddress {
  '@type': 'PostalAddress'
  streetAddress?: string
  postalCode?: string
  addressLocality?: string
  addressRegion?: string
  addressCountry: 'FI'
}

export interface EventPulseGeoCoordinates {
  '@type': 'GeoCoordinates'
  latitude: number
  longitude: number
}

export interface EventPulsePlace {
  '@type': 'Place'
  name: string
  address: EventPulsePostalAddress
  geo?: EventPulseGeoCoordinates
}

export interface EventPulseOrganization {
  '@type': 'Organization'
  name: string
  url?: string
}

export interface EventPulseOffer {
  '@type': 'Offer'
  price: string
  priceCurrency: 'EUR'
  availability: 'https://schema.org/InStock'
  url?: string
}

export interface EventPulseSchedule {
  '@type': 'Schedule'
  endDate: string
}

export interface EventPulseEventItem {
  '@context': 'https://schema.org'
  '@type': 'Event'
  '@id': string
  name: string
  description?: string
  startDate: string
  endDate?: string
  eventSchedule?: EventPulseSchedule
  eventStatus: 'https://schema.org/EventScheduled'
  eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode'
  location: EventPulsePlace
  organizer?: EventPulseOrganization
  publisher?: EventPulseOrganization
  isAccessibleForFree?: boolean
  offers?: EventPulseOffer
  inLanguage: string
  typicalAgeRange: string
  keywords: string[]
  url?: string
  sameAs?: string
}

export interface EventPulseListItem {
  '@type': 'ListItem'
  position: number
  item: EventPulseEventItem
}

export interface EventPulseJsonLdFeed {
  '@context': 'https://schema.org'
  '@type': 'ItemList'
  name: string
  numberOfItems: number
  itemListElement: EventPulseListItem[]
}

export interface EventPulseSerializeOptions {
  feedName?: string
}

const DEFAULT_FEED_NAME = 'EventPulse Standardized Family Events Feed'

function formatEventPulseId(event: CanonicalEvent): string {
  if (event.id.startsWith('urn:')) return event.id
  const safeId = event.id
    .toLowerCase()
    .replace(/[^a-z0-9:_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `urn:eventpulse:${event.source}:${safeId || 'event'}`
}

function toTypicalAgeRange(ageGroups: readonly string[]): string {
  if (
    ageGroups.length === 0 ||
    ageGroups.includes(CANONICAL_AGE_FILTERS[4])
  ) {
    return 'All ages'
  }

  let minAge = Number.POSITIVE_INFINITY
  let maxAge = Number.NEGATIVE_INFINITY

  if (ageGroups.includes(CANONICAL_AGE_FILTERS[0])) {
    minAge = Math.min(minAge, 0)
    maxAge = Math.max(maxAge, 3)
  }
  if (ageGroups.includes(CANONICAL_AGE_FILTERS[1])) {
    minAge = Math.min(minAge, 4)
    maxAge = Math.max(maxAge, 6)
  }
  if (ageGroups.includes(CANONICAL_AGE_FILTERS[2])) {
    minAge = Math.min(minAge, 7)
    maxAge = Math.max(maxAge, 12)
  }
  if (ageGroups.includes(CANONICAL_AGE_FILTERS[3])) {
    minAge = Math.min(minAge, 13)
    maxAge = Math.max(maxAge, 18)
  }

  if (!Number.isFinite(minAge) || !Number.isFinite(maxAge)) {
    return 'All ages'
  }
  return `${minAge}-${maxAge}`
}

function serializeLocation(venue: CanonicalVenue): EventPulsePlace {
  const address: EventPulsePostalAddress = {
    '@type': 'PostalAddress',
    ...(venue.streetAddress ? { streetAddress: venue.streetAddress } : {}),
    ...(venue.postalCode ? { postalCode: venue.postalCode } : {}),
    ...(venue.municipality ? { addressLocality: venue.municipality } : {}),
    ...(venue.district ? { addressRegion: venue.district } : {}),
    addressCountry: 'FI',
  }

  const hasVerifiedCoords =
    venue.geoConfidence !== 'unverified' &&
    venue.lat !== null &&
    venue.lon !== null &&
    Number.isFinite(venue.lat) &&
    Number.isFinite(venue.lon)

  return {
    '@type': 'Place',
    name: venue.name,
    address,
    ...(hasVerifiedCoords
      ? {
          geo: {
            '@type': 'GeoCoordinates' as const,
            latitude: venue.lat as number,
            longitude: venue.lon as number,
          },
        }
      : {}),
  }
}

function extractNumericPrice(priceText: string | null): string | null {
  if (!priceText) return null
  const match = priceText.match(/(\d+(?:[.,]\d{1,2})?)/)
  if (!match) return null
  return match[1].replace(',', '.')
}

function serializeOffer(event: CanonicalEvent): EventPulseOffer | undefined {
  if (event.isFree === true) {
    return {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'EUR',
      availability: 'https://schema.org/InStock',
      ...(event.url ? { url: event.url } : {}),
    }
  }

  if (event.isFree === false) {
    const numericPrice = extractNumericPrice(event.priceText)
    if (numericPrice !== null) {
      return {
        '@type': 'Offer',
        price: numericPrice,
        priceCurrency: 'EUR',
        availability: 'https://schema.org/InStock',
        ...(event.url ? { url: event.url } : {}),
      }
    }
  }

  return undefined
}

function buildLahellaAttributionUrl(sourceId: string): string {
  return `https://www.lahella.fi/fi-FI/activities/${encodeURIComponent(sourceId.trim())}/`
}

function serializeEventItem(event: CanonicalEvent): EventPulseEventItem {
  const isLahella = event.source === 'lahella'
  const lahellaUrl = isLahella
    ? buildLahellaAttributionUrl(event.sourceId)
    : undefined
  const effectiveUrl = event.url || lahellaUrl
  const offer = serializeOffer(
    effectiveUrl !== event.url ? { ...event, url: effectiveUrl ?? null } : event,
  )
  const organizer: EventPulseOrganization | undefined = event.organizerName
    ? {
        '@type': 'Organization',
        name: event.organizerName,
        ...(event.organizerUrl ? { url: event.organizerUrl } : {}),
      }
    : undefined

  const publisher: EventPulseOrganization | undefined = isLahella
    ? {
        '@type': 'Organization',
        name: 'Lähellä.fi',
        url: 'https://www.lahella.fi/',
      }
    : undefined

  const descriptionWithAttribution = isLahella
    ? event.description
      ? /lähde:\s*lähellä\.fi/i.test(event.description)
        ? event.description
        : `${event.description} (Lähde: Lähellä.fi)`
      : 'Lähde: Lähellä.fi'
    : event.description || undefined

  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    '@id': formatEventPulseId(event),
    name: event.title,
    ...(descriptionWithAttribution ? { description: descriptionWithAttribution } : {}),
    startDate: event.startTime,
    ...(event.endTime ? { endDate: event.endTime } : {}),
    ...(event.recurrenceEnd
      ? {
          eventSchedule: {
            '@type': 'Schedule',
            endDate: event.recurrenceEnd,
          },
        }
      : {}),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: serializeLocation(event.venue),
    ...(organizer ? { organizer } : {}),
    ...(publisher ? { publisher } : {}),
    ...(typeof event.isFree === 'boolean'
      ? { isAccessibleForFree: event.isFree }
      : {}),
    ...(offer ? { offers: offer } : {}),
    inLanguage: event.language || 'fi',
    typicalAgeRange: toTypicalAgeRange(event.ageGroups),
    keywords: Array.from(new Set(event.tags)),
    ...(effectiveUrl ? { url: effectiveUrl } : {}),
    ...(lahellaUrl ? { sameAs: lahellaUrl } : {}),
  }
}

/**
 * Pure serializer converting CanonicalEvent[] into a Schema.org JSON-LD ItemList
 * structurally compatible with EventPulse (`docs/reference/eventpulse-sample.json`).
 */
export function toEventPulseJsonLd(
  events: readonly CanonicalEvent[],
  options: EventPulseSerializeOptions = {},
): EventPulseJsonLdFeed {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: options.feedName ?? DEFAULT_FEED_NAME,
    numberOfItems: events.length,
    itemListElement: events.map((event, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      item: serializeEventItem(event),
    })),
  }
}
