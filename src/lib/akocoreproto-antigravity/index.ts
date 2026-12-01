export type {
  CanonicalEvent,
  CanonicalVenue,
  ClassificationMethod,
  ClassifierDecisionCategory,
  ContentCategory,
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
  LAHELLA_DEFAULT_LIMIT,
  LAHELLA_DEFAULT_MAX_PAGES_PER_REGION,
  LAHELLA_DEFAULT_TIMEOUT_MS,
  LAHELLA_PKS_REGIONS,
  LAHELLA_PUBLIC_SITE_URL,
  buildLahellaActivityUrl,
  classifyLahellaDeterministically,
  fetchLahellaEvents,
  normalizeLahellaActivity,
  resolveUpcomingLahellaSchedule,
  type DeterministicLahellaClassification,
  type LahellaAdapterOptions,
} from './adapters/lahella'

export {
  DEFAULT_GEMINI_CLASSIFIER_MODEL,
  DEFAULT_GENAI_BATCH_SIZE,
  DEFAULT_GENAI_TIMEOUT_MS,
  classifyGrayAreaEvents,
  computeClassificationHash,
  type CachedClassificationRecord,
  type ClassificationHashInput,
  type GenAiClassificationResult,
  type GenAiClassificationStats,
  type GenAiClassifierOptions,
  type GenAiVerdict,
} from './classifier-genai'

export {
  KIRKONTAPAHTUMAT_CATEGORIES,
  KIRKONTAPAHTUMAT_DAYS,
  KIRKONTAPAHTUMAT_KML_URL,
  SEURAKUNNAT_DEFAULT_TIMEOUT_MS,
  VANTAA_LUKKARI_EVENTS_URL,
  VANTAA_LUKKARI_VENUES_URL,
  extractCoordsFromGoogleMapsUrl,
  fetchSeurakunnatEvents,
  helsinkiWallTimeToIso,
  normalizeVantaaLukkariEvents,
  parseKirkontapahtumatKml,
  type SeurakunnatAdapterOptions,
} from './adapters/seurakunnat'

export {
  KARO_EVENTPULSE_DEFAULT_TIMEOUT_MS,
  KARO_EVENTPULSE_DEFAULT_URL,
  fetchKaroEventPulseEvents,
  normalizeKaroEventRow,
  type KaroEventPulseAdapterOptions,
} from './adapters/karoEventPulse'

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
