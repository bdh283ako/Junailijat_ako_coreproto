import 'server-only'

import {
  fetchLahellaEvents,
  type LahellaAdapterOptions,
} from '../adapters/lahella'
import {
  fetchLinkedEvents,
  type LinkedEventsAdapterOptions,
} from '../adapters/linkedEvents'
import {
  fetchSeurakunnatEvents,
  type SeurakunnatAdapterOptions,
} from '../adapters/seurakunnat'
import {
  fetchKaroEventPulseEvents,
  type KaroEventPulseAdapterOptions,
} from '../adapters/karoEventPulse'
import { classifyRegistrationStatus } from '../classification'
import {
  classifyGrayAreaEvents,
  type CachedClassificationRecord,
  type GenAiClassificationStats,
  type GenAiClassifierOptions,
} from '../classifier-genai'
import { normalizeSupportedMunicipality } from '../geo/venueNormalizer'
import { APP_REGIONS, type AppRegionId } from '../regions'
import {
  geocodeFallbackVenuesInDb,
  isDigitransitConfigured,
} from '../geo/geocoder'
import { runEventDeduplication } from '../deduplication'
import type {
  CanonicalEvent,
  CanonicalVenue,
  ClassificationMethod,
  ContentCategory,
  FeedAdapterResult,
  FeedSourceId,
  GeoConfidence,
  PricingStatus,
} from '../types'
import { getSharedPostgresPool } from './pool'
import {
  ensureAgSchema as ensureSchemaOnPool,
  type PgClientLike,
  type PgPoolLike,
} from './schema'
import {
  getFeedConfig,
  listFeedConfigs,
  type FeedConfigRecord,
} from './adminRepository'

export type FeedSyncStatus = 'ok' | 'partial' | 'error'

export interface FeedSyncRunSummary {
  runId: number
  source: FeedSourceId
  startedAt: string
  fetchedAt: string
  status: FeedSyncStatus
  rawCount: number
  filteredCount: number
  upsertedCount: number
  expiredCount: number
  durationMs: number
  countsByCategory?: Record<ContentCategory, number>
  classificationStats?: GenAiClassificationStats
  error?: string
}

export interface SyncFeedOptions {
  pool?: PgPoolLike
  linkedEvents?: LinkedEventsAdapterOptions
  lahella?: LahellaAdapterOptions
  seurakunnat?: SeurakunnatAdapterOptions
  karoEventPulse?: KaroEventPulseAdapterOptions
  genai?: GenAiClassifierOptions
}

export interface SyncAllFeedsOptions extends SyncFeedOptions {
  sources?: readonly ('linked-events' | 'lahella' | 'seurakunnat' | 'karo-eventpulse')[]
}

export interface SyncAllFeedsResult {
  startedAt: string
  completedAt: string
  durationMs: number
  runs: FeedSyncRunSummary[]
  totals: {
    rawCount: number
    filteredCount: number
    upsertedCount: number
    expiredCount: number
    countsByCategory: Record<ContentCategory, number>
  }
  hasErrors: boolean
}

export interface QueryAgEventsFilters {
  region?: AppRegionId
  municipality?: string
  ageGroup?: string
  isFree?: boolean
  q?: string
  source?: FeedSourceId
  category?: ContentCategory
  includeDuplicates?: boolean
  limit?: number
}

export interface QueryAgEventsOptions {
  pool?: PgPoolLike
}

export interface QueryAgEventsResult {
  events: CanonicalEvent[]
  total: number
  countsBySource: Record<FeedSourceId, number>
  countsByCategory: Record<ContentCategory, number>
  countsByMunicipality: Record<string, number>
  latestSyncRuns: FeedSyncRunSummary[]
  lastSyncedAt: string | null
}

const DEFAULT_SYNC_SOURCES: readonly ('linked-events' | 'lahella' | 'seurakunnat' | 'karo-eventpulse')[] = [
  'linked-events',
  'lahella',
  'seurakunnat',
  'karo-eventpulse',
]
const DEFAULT_QUERY_LIMIT = 100
const MAX_QUERY_LIMIT = 500

/**
 * Ensures the isolated akocoreproto-antigravity PostgreSQL tables (`ag_venues`,
 * `ag_sync_runs`, `ag_events`) and indexes exist using the shared connection pool
 * (`DATABASE_URL` / `POSTGRES_URL`).
 */
export async function ensureAgSchema(pool?: PgPoolLike): Promise<void> {
  const resolvedPool = await getSharedPostgresPool(pool)
  await ensureSchemaOnPool(resolvedPool)
}

function toIsoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isNaN(parsed) ? value : new Date(parsed).toISOString()
  }
  return new Date(0).toISOString()
}

function toNullableIsoString(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Date.parse(value)
    return Number.isNaN(parsed) ? value : new Date(parsed).toISOString()
  }
  return null
}

function toFiniteNullableNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string')
  }
  return []
}

function toContentCategory(value: unknown): ContentCategory {
  return value === 'tuki-ja-mielenterveys'
    ? 'tuki-ja-mielenterveys'
    : 'perhe-ja-harrastus'
}

function toClassificationMethod(value: unknown): ClassificationMethod {
  if (value === 'genai' || value === 'deterministic-fallback') return value
  return 'deterministic'
}

async function runAdapterForSource(
  sourceId: FeedSourceId,
  options: SyncFeedOptions,
  feedConfig: FeedConfigRecord | null,
): Promise<FeedAdapterResult> {
  if (sourceId === 'linked-events') {
    return fetchLinkedEvents({
      ...(feedConfig
        ? {
            timeoutMs: feedConfig.timeoutMs,
            pageSize: feedConfig.pageSize,
            includeGeneralFallback: feedConfig.includeGeneralFallback,
          }
        : {}),
      ...options.linkedEvents,
    })
  }
  if (sourceId === 'lahella') {
    return fetchLahellaEvents({
      ...(feedConfig
        ? {
            timeoutMs: feedConfig.timeoutMs,
            limit: feedConfig.pageSize,
            maxPagesPerRegion: feedConfig.maxPages,
            physicalPlacesOnly: feedConfig.physicalPlacesOnly,
          }
        : {}),
      ...options.lahella,
    })
  }
  if (sourceId === 'seurakunnat') {
    return fetchSeurakunnatEvents({
      ...(feedConfig
        ? {
            timeoutMs: feedConfig.timeoutMs,
          }
        : {}),
      ...options.seurakunnat,
    })
  }
  if (sourceId === 'karo-eventpulse') {
    return fetchKaroEventPulseEvents({
      ...(feedConfig
        ? {
            timeoutMs: feedConfig.timeoutMs,
          }
        : {}),
      ...options.karoEventPulse,
    })
  }
  return {
    source: sourceId,
    events: [],
    fetchedAt: new Date().toISOString(),
    rawCount: 0,
    filteredCount: 0,
    durationMs: 0,
    error: `Adapter for source '${sourceId}' is not yet implemented in akocoreproto-antigravity.`,
  }
}

function applyAdminExcludeKeywords(
  events: CanonicalEvent[],
  keywords: readonly string[],
): CanonicalEvent[] {
  if (keywords.length === 0) return events
  const normalized = keywords.map((k) => k.trim().toLowerCase()).filter(Boolean)
  if (normalized.length === 0) return events
  return events.filter((evt) => {
    const haystack =
      `${evt.title} ${evt.description ?? ''} ${evt.venue.name}`.toLowerCase()
    return !normalized.some((kw) => haystack.includes(kw))
  })
}

interface CachedClassificationRow {
  classification_hash: string
  content_category: ContentCategory
  classification_tags: string[] | null
  classification_method: ClassificationMethod
  classification_reason: string | null
}

async function loadCachedGenAiClassifications(
  pool: PgPoolLike,
  hashes: readonly string[],
): Promise<Map<string, CachedClassificationRecord>> {
  const map = new Map<string, CachedClassificationRecord>()
  const uniqueHashes = Array.from(new Set(hashes.filter(Boolean)))
  if (uniqueHashes.length === 0) return map

  const res = await pool.query<CachedClassificationRow>(
    `SELECT DISTINCT ON (classification_hash)
       classification_hash,
       content_category,
       classification_tags,
       classification_method,
       classification_reason
     FROM ag_events
     WHERE classification_hash = ANY($1::text[])
       AND classification_method = 'genai'
     ORDER BY classification_hash, updated_at DESC`,
    [uniqueHashes],
  )

  for (const row of res.rows) {
    map.set(row.classification_hash, {
      classificationHash: row.classification_hash,
      contentCategory: toContentCategory(row.content_category),
      classificationTags: toStringArray(row.classification_tags),
      classificationMethod: toClassificationMethod(row.classification_method),
      classificationReason: row.classification_reason,
    })
  }
  return map
}

const UPSERT_VENUE_SQL = `
  INSERT INTO ag_venues (
    venue_key,
    name,
    street_address,
    postal_code,
    municipality,
    district,
    lat,
    lon,
    geo_confidence,
    source_ref,
    updated_at
  )
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
  ON CONFLICT (venue_key) DO UPDATE SET
    name = CASE
      WHEN ag_venues.verified_manually THEN ag_venues.name
      ELSE EXCLUDED.name
    END,
    street_address = CASE
      WHEN ag_venues.verified_manually THEN ag_venues.street_address
      ELSE COALESCE(EXCLUDED.street_address, ag_venues.street_address)
    END,
    postal_code = CASE
      WHEN ag_venues.verified_manually THEN ag_venues.postal_code
      ELSE COALESCE(EXCLUDED.postal_code, ag_venues.postal_code)
    END,
    municipality = CASE
      WHEN ag_venues.verified_manually THEN ag_venues.municipality
      ELSE COALESCE(EXCLUDED.municipality, ag_venues.municipality)
    END,
    district = CASE
      WHEN ag_venues.verified_manually THEN ag_venues.district
      ELSE COALESCE(EXCLUDED.district, ag_venues.district)
    END,
    lat = CASE
      WHEN ag_venues.verified_manually THEN ag_venues.lat
      WHEN ag_venues.geo_confidence = 'exact' AND EXCLUDED.geo_confidence <> 'exact' THEN ag_venues.lat
      ELSE EXCLUDED.lat
    END,
    lon = CASE
      WHEN ag_venues.verified_manually THEN ag_venues.lon
      WHEN ag_venues.geo_confidence = 'exact' AND EXCLUDED.geo_confidence <> 'exact' THEN ag_venues.lon
      ELSE EXCLUDED.lon
    END,
    geo_confidence = CASE
      WHEN ag_venues.verified_manually THEN ag_venues.geo_confidence
      WHEN ag_venues.geo_confidence = 'exact' AND EXCLUDED.geo_confidence <> 'exact' THEN ag_venues.geo_confidence
      ELSE EXCLUDED.geo_confidence
    END,
    source_ref = COALESCE(EXCLUDED.source_ref, ag_venues.source_ref),
    updated_at = NOW()
  RETURNING id
`

const UPSERT_EVENT_SQL = `
  INSERT INTO ag_events (
    id,
    source,
    source_id,
    venue_id,
    title,
    description,
    start_time,
    end_time,
    recurrence_end,
    age_group,
    age_groups,
    is_free,
    pricing_status,
    price_text,
    registration_status,
    url,
    organizer_name,
    organizer_url,
    language,
    tags,
    content_category,
    classification_tags,
    classification_method,
    classification_reason,
    classification_hash,
    last_seen_run_id,
    is_active,
    updated_at
  )
  VALUES (
    $1, $2, $3, $4, $5, $6,
    $7::timestamptz, $8::timestamptz, $9::timestamptz,
    $10, $11::text[], $12, $13, $14, $15,
    $16, $17, $18, $19, $20::text[],
    $21, $22::text[], $23, $24, $25,
    $26, TRUE, NOW()
  )
  ON CONFLICT (source, source_id) DO UPDATE SET
    venue_id = EXCLUDED.venue_id,
    title = EXCLUDED.title,
    description = EXCLUDED.description,
    start_time = EXCLUDED.start_time,
    end_time = EXCLUDED.end_time,
    recurrence_end = EXCLUDED.recurrence_end,
    age_group = EXCLUDED.age_group,
    age_groups = EXCLUDED.age_groups,
    is_free = EXCLUDED.is_free,
    pricing_status = EXCLUDED.pricing_status,
    price_text = EXCLUDED.price_text,
    registration_status = EXCLUDED.registration_status,
    url = EXCLUDED.url,
    organizer_name = EXCLUDED.organizer_name,
    organizer_url = EXCLUDED.organizer_url,
    language = EXCLUDED.language,
    tags = EXCLUDED.tags,
    content_category = EXCLUDED.content_category,
    classification_tags = EXCLUDED.classification_tags,
    classification_method = EXCLUDED.classification_method,
    classification_reason = EXCLUDED.classification_reason,
    classification_hash = EXCLUDED.classification_hash,
    last_seen_run_id = EXCLUDED.last_seen_run_id,
    is_active = TRUE,
    updated_at = NOW()
`

async function upsertVenue(
  client: PgClientLike,
  venue: CanonicalVenue,
): Promise<number> {
  const res = await client.query<{ id: string | number }>(UPSERT_VENUE_SQL, [
    venue.venueKey,
    venue.name,
    venue.streetAddress,
    venue.postalCode,
    venue.municipality,
    venue.district,
    venue.lat,
    venue.lon,
    venue.geoConfidence,
    venue.sourceRef,
  ])
  const id = Number(res.rows[0]?.id)
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error(`Failed to resolve database ID for venue '${venue.venueKey}'.`)
  }
  return id
}

/**
 * Fetches a single feed source via its adapter, runs Phase 3 hybrid GenAI classification
 * (with SHA-256 DB cache & automatic deterministic fallback) on gray-area candidates,
 * persists an `ag_sync_runs` row, upserts `ag_venues` and `ag_events`, and marks expired
 * or removed events as `is_active = false`.
 */
export async function syncFeedSource(
  sourceId: FeedSourceId,
  options: SyncFeedOptions = {},
): Promise<FeedSyncRunSummary> {
  const pool = await getSharedPostgresPool(options.pool)
  await ensureSchemaOnPool(pool)

  const startedMs = Date.now()
  const startedAt = new Date(startedMs).toISOString()

  const feedConfig = await getFeedConfig(sourceId, pool)
  const adapterResult = await runAdapterForSource(sourceId, options, feedConfig)
  const eventsAfterAdminExcludes = applyAdminExcludeKeywords(
    adapterResult.events,
    feedConfig?.extraExcludeKeywords ?? [],
  )

  const useGenAi = feedConfig ? feedConfig.genaiEnabled : true
  const candidateHashes = useGenAi
    ? eventsAfterAdminExcludes
        .filter((event) => event.needsGenAiClassification && event.classificationHash)
        .map((event) => event.classificationHash as string)
    : []

  const cachedByHash = await loadCachedGenAiClassifications(pool, candidateHashes)
  const classified = await classifyGrayAreaEvents(
    eventsAfterAdminExcludes,
    cachedByHash,
    useGenAi ? options.genai : { ...options.genai, apiKey: '' },
  )
  const finalEvents = classified.events

  const countsByCategory: Record<ContentCategory, number> = {
    'perhe-ja-harrastus': 0,
    'tuki-ja-mielenterveys': 0,
  }
  for (const event of finalEvents) {
    countsByCategory[event.contentCategory] += 1
  }

  const status: FeedSyncStatus = adapterResult.error
    ? finalEvents.length > 0
      ? 'partial'
      : 'error'
    : 'ok'

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    const runInsert = await client.query<{ id: string | number }>(
      `INSERT INTO ag_sync_runs (
        source, started_at, fetched_at, status,
        raw_count, filtered_count, upserted_count, expired_count,
        duration_ms, error
      )
      VALUES ($1, $2::timestamptz, $3::timestamptz, $4, $5, $6, 0, 0, $7, $8)
      RETURNING id`,
      [
        sourceId,
        startedAt,
        adapterResult.fetchedAt,
        status,
        adapterResult.rawCount,
        finalEvents.length,
        adapterResult.durationMs,
        adapterResult.error ?? null,
      ],
    )
    const runId = Number(runInsert.rows[0]?.id)

    const venueIdByKey = new Map<string, number>()
    let upsertedCount = 0

    for (const event of finalEvents) {
      let venueDbId = venueIdByKey.get(event.venue.venueKey)
      if (venueDbId === undefined) {
        venueDbId = await upsertVenue(client, event.venue)
        venueIdByKey.set(event.venue.venueKey, venueDbId)
      }

      await client.query(UPSERT_EVENT_SQL, [
        event.id,
        event.source,
        event.sourceId,
        venueDbId,
        event.title,
        event.description,
        event.startTime,
        event.endTime,
        event.recurrenceEnd,
        event.ageGroup,
        event.ageGroups,
        event.isFree,
        event.pricingStatus,
        event.priceText,
        event.registrationStatus ??
          classifyRegistrationStatus({ title: event.title, description: event.description }),
        event.url,
        event.organizerName,
        event.organizerUrl,
        event.language,
        event.tags,
        event.contentCategory,
        event.classificationTags,
        event.classificationMethod,
        event.classificationReason,
        event.classificationHash,
        runId,
      ])
      upsertedCount += 1
    }

    const expireResult =
      (sourceId === 'lahella' ||
        sourceId === 'seurakunnat' ||
        sourceId === 'karo-eventpulse') &&
      status === 'ok' &&
      upsertedCount > 0
        ? await client.query(
            `UPDATE ag_events
             SET is_active = FALSE, updated_at = NOW()
             WHERE source = $1
               AND is_active = TRUE
               AND (
                 COALESCE(recurrence_end, end_time, start_time) < NOW()
                 OR last_seen_run_id IS DISTINCT FROM $2
               )`,
            [sourceId, runId],
          )
        : await client.query(
            `UPDATE ag_events
             SET is_active = FALSE, updated_at = NOW()
             WHERE source = $1
               AND is_active = TRUE
               AND COALESCE(recurrence_end, end_time, start_time) < NOW()`,
            [sourceId],
          )
    const expiredCount = expireResult.rowCount ?? 0
    const totalDurationMs = Math.max(adapterResult.durationMs, Date.now() - startedMs)

    await client.query(
      `UPDATE ag_sync_runs
       SET upserted_count = $1,
           expired_count = $2,
           duration_ms = $3
       WHERE id = $4`,
      [upsertedCount, expiredCount, totalDurationMs, runId],
    )

    await client.query('COMMIT')

    return {
      runId,
      source: sourceId,
      startedAt,
      fetchedAt: adapterResult.fetchedAt,
      status,
      rawCount: adapterResult.rawCount,
      filteredCount: finalEvents.length,
      upsertedCount,
      expiredCount,
      durationMs: totalDurationMs,
      countsByCategory,
      classificationStats: classified.stats,
      ...(adapterResult.error ? { error: adapterResult.error } : {}),
    }
  } catch (error) {
    try {
      await client.query('ROLLBACK')
    } catch {
      // Ignore rollback failure when propagating original error.
    }
    throw error
  } finally {
    client.release()
  }
}

/**
 * Synchronizes all configured feed sources (`linked-events`, `lahella`) in parallel
 * into PostgreSQL and returns a combined sync summary.
 */
export async function syncAllFeeds(
  options: SyncAllFeedsOptions = {},
): Promise<SyncAllFeedsResult> {
  const startedMs = Date.now()
  const startedAt = new Date(startedMs).toISOString()

  const pool = await getSharedPostgresPool(options.pool)
  await ensureSchemaOnPool(pool)

  let sources: readonly FeedSourceId[] = options.sources ?? DEFAULT_SYNC_SOURCES
  if (!options.sources) {
    const configs = await listFeedConfigs(pool)
    const enabledSet = new Set(
      configs.filter((c) => c.enabled).map((c) => c.source),
    )
    if (configs.length > 0) {
      sources = DEFAULT_SYNC_SOURCES.filter((s) => enabledSet.has(s))
    }
  }

  const settled = await Promise.allSettled(
    sources.map((sourceId) => syncFeedSource(sourceId, { ...options, pool })),
  )

  // Geokoodataan puuttuvat/fallback-paikat Digitransitilla ennen duplikaattipäättelyä
  if (isDigitransitConfigured()) {
    try {
      await geocodeFallbackVenuesInDb({ limit: 15, includeUnverified: true }, pool)
    } catch (geoErr) {
      console.warn('[syncAllFeeds] geocodeFallbackVenuesInDb failed:', geoErr)
    }
  }

  // Päivitetään deterministinen duplikaattipäättely kannassa (kaikki raakarivit säilyvät)
  try {
    await runEventDeduplication({ pool, useGemini: false })
  } catch (dedupErr) {
    console.warn('[syncAllFeeds] runEventDeduplication failed:', dedupErr)
  }

  const runs: FeedSyncRunSummary[] = settled.map((outcome, index) => {
    const source = sources[index]
    if (outcome.status === 'fulfilled') return outcome.value
    const nowIso = new Date().toISOString()
    return {
      runId: 0,
      source,
      startedAt,
      fetchedAt: nowIso,
      status: 'error',
      rawCount: 0,
      filteredCount: 0,
      upsertedCount: 0,
      expiredCount: 0,
      durationMs: Date.now() - startedMs,
      error:
        outcome.reason instanceof Error
          ? outcome.reason.message
          : 'SYNC_FAILED',
    }
  })

  const totals = runs.reduce(
    (acc, run) => ({
      rawCount: acc.rawCount + run.rawCount,
      filteredCount: acc.filteredCount + run.filteredCount,
      upsertedCount: acc.upsertedCount + run.upsertedCount,
      expiredCount: acc.expiredCount + run.expiredCount,
      countsByCategory: {
        'perhe-ja-harrastus':
          acc.countsByCategory['perhe-ja-harrastus'] +
          (run.countsByCategory?.['perhe-ja-harrastus'] ?? 0),
        'tuki-ja-mielenterveys':
          acc.countsByCategory['tuki-ja-mielenterveys'] +
          (run.countsByCategory?.['tuki-ja-mielenterveys'] ?? 0),
      },
    }),
    {
      rawCount: 0,
      filteredCount: 0,
      upsertedCount: 0,
      expiredCount: 0,
      countsByCategory: {
        'perhe-ja-harrastus': 0,
        'tuki-ja-mielenterveys': 0,
      } as Record<ContentCategory, number>,
    },
  )

  const completedAt = new Date().toISOString()

  return {
    startedAt,
    completedAt,
    durationMs: Date.now() - startedMs,
    runs,
    totals,
    hasErrors: runs.some((run) => run.status === 'error'),
  }
}

interface JoinedEventRow {
  id: string
  source: FeedSourceId
  source_id: string
  title: string
  description: string | null
  start_time: Date | string
  end_time: Date | string | null
  recurrence_end: Date | string | null
  age_group: string
  age_groups: string[] | null
  is_free: boolean | null
  pricing_status: PricingStatus
  price_text: string | null
  registration_status?: string | null
  url: string | null
  organizer_name: string | null
  organizer_url: string | null
  language: string
  tags: string[] | null
  content_category: ContentCategory | string
  classification_tags: string[] | null
  classification_method: ClassificationMethod | string
  classification_reason: string | null
  classification_hash: string | null
  venue_key: string
  venue_name: string
  venue_street_address: string | null
  venue_postal_code: string | null
  venue_municipality: string | null
  venue_district: string | null
  venue_lat: number | string | null
  venue_lon: number | string | null
  venue_geo_confidence: GeoConfidence
  venue_source_ref: string | null
}

interface SyncRunRow {
  id: string | number
  source: FeedSourceId
  started_at: Date | string
  fetched_at: Date | string
  status: FeedSyncStatus
  raw_count: number
  filtered_count: number
  upserted_count: number
  expired_count: number
  duration_ms: number
  error: string | null
}

function mapJoinedRowToCanonicalEvent(row: JoinedEventRow): CanonicalEvent {
  const venue: CanonicalVenue = {
    id: row.venue_key,
    venueKey: row.venue_key,
    name: row.venue_name,
    streetAddress: row.venue_street_address,
    postalCode: row.venue_postal_code,
    municipality: row.venue_municipality,
    district: row.venue_district,
    lat: toFiniteNullableNumber(row.venue_lat),
    lon: toFiniteNullableNumber(row.venue_lon),
    geoConfidence: row.venue_geo_confidence,
    sourceRef: row.venue_source_ref,
  }

  return {
    id: row.id,
    sourceId: row.source_id,
    source: row.source,
    title: row.title,
    description: row.description,
    startTime: toIsoString(row.start_time),
    endTime: toNullableIsoString(row.end_time),
    recurrenceEnd: toNullableIsoString(row.recurrence_end),
    ageGroup: row.age_group,
    ageGroups: toStringArray(row.age_groups),
    isFree: typeof row.is_free === 'boolean' ? row.is_free : null,
    pricingStatus: row.pricing_status,
    priceText: row.price_text,
    registrationStatus:
      row.registration_status === 'drop-in' || row.registration_status === 'registration-required'
        ? row.registration_status
        : classifyRegistrationStatus({ title: row.title, description: row.description }),
    url: row.url,
    organizerName: row.organizer_name,
    organizerUrl: row.organizer_url,
    language: row.language || 'fi',
    tags: toStringArray(row.tags),
    contentCategory: toContentCategory(row.content_category),
    classificationTags: toStringArray(row.classification_tags),
    classificationMethod: toClassificationMethod(row.classification_method),
    classificationReason: row.classification_reason,
    classificationHash: row.classification_hash,
    venue,
  }
}

function mapSyncRunRow(row: SyncRunRow): FeedSyncRunSummary {
  return {
    runId: Number(row.id),
    source: row.source,
    startedAt: toIsoString(row.started_at),
    fetchedAt: toIsoString(row.fetched_at),
    status: row.status,
    rawCount: Number(row.raw_count),
    filteredCount: Number(row.filtered_count),
    upsertedCount: Number(row.upserted_count),
    expiredCount: Number(row.expired_count),
    durationMs: Number(row.duration_ms),
    ...(row.error ? { error: row.error } : {}),
  }
}

/**
 * Queries active upcoming canonical events from `ag_events` / `ag_venues` with optional
 * filtering (`municipality`, `ageGroup`, `isFree`, Finnish FTS `q`, `source`, `category`,
 * `limit`) and returns latest `ag_sync_runs` metadata per source.
 */
export async function queryAgEvents(
  filters: QueryAgEventsFilters = {},
  options: QueryAgEventsOptions = {},
): Promise<QueryAgEventsResult> {
  const pool = await getSharedPostgresPool(options.pool)
  await ensureSchemaOnPool(pool)

  const whereClauses: string[] = [
    'e.is_active = TRUE',
    'COALESCE(e.recurrence_end, e.end_time, e.start_time) >= NOW()',
    ...(filters.includeDuplicates ? [] : ['e.duplicate_of_id IS NULL']),
  ]
  const params: unknown[] = []

  const pushParam = (value: unknown): string => {
    params.push(value)
    return `$${params.length}`
  }

  if (filters.region) {
    const regionCfg = APP_REGIONS[filters.region]
    const regionMunicipalities = regionCfg.municipalities.map((m) => m.toLowerCase())
    const regionSources = [...regionCfg.allowedSources]
    const pMun = pushParam(regionMunicipalities)
    const pSrc = pushParam(regionSources)
    whereClauses.push(`LOWER(v.municipality) = ANY(${pMun}::text[])`)
    whereClauses.push(`e.source = ANY(${pSrc}::text[])`)
  }

  const rawMunicipality = filters.municipality?.trim()
  if (rawMunicipality && rawMunicipality.toLowerCase() !== 'all') {
    const normalizedMunicipality =
      normalizeSupportedMunicipality(rawMunicipality) ?? rawMunicipality
    const p = pushParam(normalizedMunicipality)
    whereClauses.push(`LOWER(v.municipality) = LOWER(${p})`)
  }

  const rawAgeGroup = filters.ageGroup?.trim()
  if (rawAgeGroup) {
    const exactParam = pushParam(rawAgeGroup)
    const likeParam = pushParam(`%${rawAgeGroup}%`)
    whereClauses.push(
      `(${exactParam} = ANY(e.age_groups) OR e.age_group ILIKE ${likeParam})`,
    )
  }

  if (typeof filters.isFree === 'boolean') {
    const p = pushParam(filters.isFree)
    whereClauses.push(`e.is_free = ${p}`)
  }

  if (filters.source) {
    const p = pushParam(filters.source)
    whereClauses.push(`e.source = ${p}`)
  }

  if (filters.category) {
    const p = pushParam(filters.category)
    whereClauses.push(`e.content_category = ${p}`)
  }

  const searchQuery = filters.q?.trim()
  let orderBySql = 'e.start_time ASC, e.id ASC'
  if (searchQuery) {
    const qParam = pushParam(searchQuery)
    const vectorExpr =
      "to_tsvector('finnish', COALESCE(e.title, '') || ' ' || COALESCE(e.description, ''))"
    const tsQueryExpr = `websearch_to_tsquery('finnish', ${qParam})`
    whereClauses.push(`${vectorExpr} @@ ${tsQueryExpr}`)
    orderBySql = `ts_rank(${vectorExpr}, ${tsQueryExpr}) DESC, e.start_time ASC, e.id ASC`
  }

  const parsedLimit =
    typeof filters.limit === 'number' && Number.isFinite(filters.limit)
      ? Math.floor(filters.limit)
      : DEFAULT_QUERY_LIMIT
  const limit = Math.max(1, Math.min(MAX_QUERY_LIMIT, parsedLimit))
  const limitParam = pushParam(limit)

  const eventsSql = `
    SELECT
      e.id,
      e.source,
      e.source_id,
      e.title,
      e.description,
      e.start_time,
      e.end_time,
      e.recurrence_end,
      e.age_group,
      e.age_groups,
      e.is_free,
      e.pricing_status,
      e.price_text,
      e.registration_status,
      e.url,
      e.organizer_name,
      e.organizer_url,
      e.language,
      e.tags,
      e.content_category,
      e.classification_tags,
      e.classification_method,
      e.classification_reason,
      e.classification_hash,
      v.venue_key,
      v.name AS venue_name,
      v.street_address AS venue_street_address,
      v.postal_code AS venue_postal_code,
      v.municipality AS venue_municipality,
      v.district AS venue_district,
      v.lat AS venue_lat,
      v.lon AS venue_lon,
      v.geo_confidence AS venue_geo_confidence,
      v.source_ref AS venue_source_ref
    FROM ag_events e
    INNER JOIN ag_venues v ON v.id = e.venue_id
    WHERE ${whereClauses.join(' AND ')}
    ORDER BY ${orderBySql}
    LIMIT ${limitParam}
  `

  const latestRunsSql = `
    SELECT DISTINCT ON (source)
      id,
      source,
      started_at,
      fetched_at,
      status,
      raw_count,
      filtered_count,
      upserted_count,
      expired_count,
      duration_ms,
      error
    FROM ag_sync_runs
    ORDER BY source, fetched_at DESC, id DESC
  `

  const [eventsRes, runsRes] = await Promise.all([
    pool.query<JoinedEventRow>(eventsSql, params),
    pool.query<SyncRunRow>(latestRunsSql),
  ])

  const events = eventsRes.rows.map(mapJoinedRowToCanonicalEvent)
  const latestSyncRuns = runsRes.rows.map(mapSyncRunRow)

  const countsBySource: Record<FeedSourceId, number> = {
    'linked-events': 0,
    lahella: 0,
    'kauniainen-web': 0,
    seurakunnat: 0,
    'karo-eventpulse': 0,
  }
  const countsByCategory: Record<ContentCategory, number> = {
    'perhe-ja-harrastus': 0,
    'tuki-ja-mielenterveys': 0,
  }
  const countsByMunicipality: Record<string, number> = {}

  for (const event of events) {
    countsBySource[event.source] = (countsBySource[event.source] ?? 0) + 1
    countsByCategory[event.contentCategory] += 1
    const municipalityKey = event.venue.municipality ?? 'Tuntematon'
    countsByMunicipality[municipalityKey] =
      (countsByMunicipality[municipalityKey] ?? 0) + 1
  }

  let lastSyncedAt: string | null = null
  for (const run of latestSyncRuns) {
    if (!lastSyncedAt || run.fetchedAt > lastSyncedAt) {
      lastSyncedAt = run.fetchedAt
    }
  }

  return {
    events,
    total: events.length,
    countsBySource,
    countsByCategory,
    countsByMunicipality,
    latestSyncRuns,
    lastSyncedAt,
  }
}
