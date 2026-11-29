export type {
  CanonicalEvent,
  CanonicalVenue,
  FeedAdapterResult,
  FeedSourceId,
  GeoConfidence,
  PksMunicipality,
  PricingStatus,
} from './types'

export {
  PKS_OUTER_BOUNDS,
  buildVenueKey,
  detectPksMunicipalityFromText,
  normalizePksMunicipality,
  normalizeVenue,
  validatePksCoordinates,
  type CoordinateValidationResult,
  type RawVenueInput,
} from './geo/venueNormalizer'

export {
  LINKED_EVENTS_BASE_URL,
  LINKED_EVENTS_DEFAULT_TIMEOUT_MS,
  LINKED_EVENTS_ENDPOINTS,
  LINKED_EVENTS_FAMILY_YSO_KEYWORDS,
  fetchLinkedEvents,
  normalizeLinkedEventRow,
  type LinkedEventsAdapterOptions,
  type LinkedEventsEndpointConfig,
} from './adapters/linkedEvents'

export {
  LAHELLA_ACTIVITIES_URL,
  LAHELLA_DEFAULT_MAX_PAGES,
  LAHELLA_DEFAULT_PAGE_SIZE,
  LAHELLA_DEFAULT_TIMEOUT_MS,
  fetchLahellaEvents,
  normalizeLahellaActivity,
  resolveUpcomingLahellaSchedule,
  type LahellaAdapterOptions,
} from './adapters/lahella'

export {
  toEventPulseJsonLd,
  type EventPulseEventItem,
  type EventPulseGeoCoordinates,
  type EventPulseJsonLdFeed,
  type EventPulseListItem,
  type EventPulseOffer,
  type EventPulseOrganization,
  type EventPulsePlace,
  type EventPulsePostalAddress,
  type EventPulseSchedule,
  type EventPulseSerializeOptions,
} from './jsonLdSerializer'
