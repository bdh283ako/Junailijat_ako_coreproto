import 'server-only'

import config from '@payload-config'
import { getPayload } from 'payload'
import {
  normalizePksMunicipality,
  validatePksCoordinates,
} from '../geo/venueNormalizer'
import type {
  ClassificationMethod,
  ContentCategory,
  FeedSourceId,
  GeoConfidence,
} from '../types'
import {
  ensureAgSchema as ensureSchemaOnPool,
  type PgPoolLike,
} from './schema'
import type { FeedSyncRunSummary, FeedSyncStatus } from './repository'

export interface FeedConfigRecord {
  source: FeedSourceId
  enabled: boolean
  timeoutMs: number
  pageSize: number
  maxPages: number
  includeGeneralFallback: boolean
  physicalPlacesOnly: boolean
  genaiEnabled: boolean
  extraExcludeKeywords: string[]
  notes: string | null
  updatedAt: string
}

export interface UpdateFeedConfigInput {
  enabled?: boolean
  timeoutMs?: number
  pageSize?: number
  maxPages?: number
  includeGeneralFallback?: boolean
  physicalPlacesOnly?: boolean
  genaiEnabled?: boolean
  extraExcludeKeywords?: string[]
  notes?: string | null
}

export interface AdminVenueRecord {
  id: number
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
  verifiedManually: boolean
  activeEventCount: number
  updatedAt: string
}

export interface UpdateAdminVenueInput {
  name?: string
  streetAddress?: string | null
  postalCode?: string | null
  municipality?: string | null
  district?: string | null
  lat?: number | null
  lon?: number | null
  verifiedManually?: boolean
}

export interface AdminEventModerationRecord {
  id: string
  source: FeedSourceId
  title: string
  startTime: string
  isActive: boolean
  contentCategory: ContentCategory
  classificationMethod: ClassificationMethod
  classificationReason: string | null
  venueName: string
  municipality: string | null
  geoConfidence: GeoConfidence
}

export interface SystemHealthSnapshot {
  generatedAt: string
  geminiApiKeyConfigured: boolean
  geminiClassifierModel: string
  activeEventsTotal: number
  hiddenOrExpiredEventsTotal: number
  countsBySource: Record<FeedSourceId, number>
  countsByCategory: Record<ContentCategory, number>
  venueGeoCounts: {
    exact: number
    municipalityFallback: number
    unverified: number
    verifiedManually: number
  }
  recentErrors: Array<{
    runId: number
    source: FeedSourceId
    status: FeedSyncStatus
    fetchedAt: string
    error: string
  }>
  alerts: Array<{
    severity: 'ok' | 'warning' | 'error'
    title: string
    detail: string
  }>
}

async function getPool(override?: PgPoolLike): Promise<PgPoolLike> {
  if (override) return override
  const payload = await getPayload({ config })
  const dbWithPool = payload.db as unknown as { pool?: PgPoolLike }
  if (!dbWithPool.pool || typeof dbWithPool.pool.query !== 'function') {
    throw new Error('PostgreSQL connection pool is not available.')
  }
  return dbWithPool.pool
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'string') {
    const ms = Date.parse(value)
    return Number.isNaN(ms) ? value : new Date(ms).toISOString()
  }
  return new Date(0).toISOString()
}

function toNullableNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const num = Number(value)
    return Number.isFinite(num) ? num : null
  }
  return null
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []
}

interface FeedConfigRow {
  source: FeedSourceId
  enabled: boolean
  timeout_ms: number
  page_size: number
  max_pages: number
  include_general_fallback: boolean
  physical_places_only: boolean
  genai_enabled: boolean
  extra_exclude_keywords: string[] | null
  notes: string | null
  updated_at: Date | string
}

function mapFeedConfigRow(row: FeedConfigRow): FeedConfigRecord {
  return {
    source: row.source,
    enabled: Boolean(row.enabled),
    timeoutMs: Number(row.timeout_ms),
    pageSize: Number(row.page_size),
    maxPages: Number(row.max_pages),
    includeGeneralFallback: Boolean(row.include_general_fallback),
    physicalPlacesOnly: Boolean(row.physical_places_only),
    genaiEnabled: Boolean(row.genai_enabled),
    extraExcludeKeywords: toStringArray(row.extra_exclude_keywords),
    notes: row.notes,
    updatedAt: toIso(row.updated_at),
  }
}

export async function listFeedConfigs(
  poolOverride?: PgPoolLike,
): Promise<FeedConfigRecord[]> {
  const pool = await getPool(poolOverride)
  await ensureSchemaOnPool(pool)
  const res = await pool.query<FeedConfigRow>(
    `SELECT source, enabled, timeout_ms, page_size, max_pages,
            include_general_fallback, physical_places_only, genai_enabled,
            extra_exclude_keywords, notes, updated_at
     FROM ag_feed_configs
     ORDER BY CASE source
       WHEN 'linked-events' THEN 1
       WHEN 'lahella' THEN 2
       WHEN 'seurakunnat' THEN 3
       ELSE 4
     END`,
  )
  return res.rows.map(mapFeedConfigRow)
}

export async function getFeedConfig(
  source: FeedSourceId,
  poolOverride?: PgPoolLike,
): Promise<FeedConfigRecord | null> {
  const pool = await getPool(poolOverride)
  await ensureSchemaOnPool(pool)
  const res = await pool.query<FeedConfigRow>(
    `SELECT source, enabled, timeout_ms, page_size, max_pages,
            include_general_fallback, physical_places_only, genai_enabled,
            extra_exclude_keywords, notes, updated_at
     FROM ag_feed_configs
     WHERE source = $1
     LIMIT 1`,
    [source],
  )
  return res.rows[0] ? mapFeedConfigRow(res.rows[0]) : null
}

export async function updateFeedConfig(
  source: FeedSourceId,
  input: UpdateFeedConfigInput,
  poolOverride?: PgPoolLike,
): Promise<FeedConfigRecord> {
  const pool = await getPool(poolOverride)
  await ensureSchemaOnPool(pool)

  const current = await getFeedConfig(source, pool)
  if (!current) {
    throw new Error(`Syötteen '${source}' konfiguraatiota ei löytynyt.`)
  }

  const nextEnabled =
    typeof input.enabled === 'boolean' ? input.enabled : current.enabled
  const nextTimeoutMs =
    typeof input.timeoutMs === 'number' && Number.isFinite(input.timeoutMs)
      ? Math.max(500, Math.min(60_000, Math.round(input.timeoutMs)))
      : current.timeoutMs
  const nextPageSize =
    typeof input.pageSize === 'number' && Number.isFinite(input.pageSize)
      ? Math.max(5, Math.min(100, Math.round(input.pageSize)))
      : current.pageSize
  const nextMaxPages =
    typeof input.maxPages === 'number' && Number.isFinite(input.maxPages)
      ? Math.max(1, Math.min(20, Math.round(input.maxPages)))
      : current.maxPages
  const nextIncludeFallback =
    typeof input.includeGeneralFallback === 'boolean'
      ? input.includeGeneralFallback
      : current.includeGeneralFallback
  const nextPhysicalOnly =
    typeof input.physicalPlacesOnly === 'boolean'
      ? input.physicalPlacesOnly
      : current.physicalPlacesOnly
  const nextGenaiEnabled =
    typeof input.genaiEnabled === 'boolean'
      ? input.genaiEnabled
      : current.genaiEnabled
  const nextKeywords = Array.isArray(input.extraExcludeKeywords)
    ? Array.from(
        new Set(
          input.extraExcludeKeywords
            .map((k) => k.trim().toLowerCase())
            .filter((k) => k.length >= 2),
        ),
      ).slice(0, 50)
    : current.extraExcludeKeywords
  const nextNotes =
    input.notes !== undefined
      ? input.notes === null
        ? null
        : input.notes.trim().slice(0, 500) || null
      : current.notes

  const res = await pool.query<FeedConfigRow>(
    `UPDATE ag_feed_configs
     SET enabled = $2,
         timeout_ms = $3,
         page_size = $4,
         max_pages = $5,
         include_general_fallback = $6,
         physical_places_only = $7,
         genai_enabled = $8,
         extra_exclude_keywords = $9::text[],
         notes = $10,
         updated_at = NOW()
     WHERE source = $1
     RETURNING source, enabled, timeout_ms, page_size, max_pages,
               include_general_fallback, physical_places_only, genai_enabled,
               extra_exclude_keywords, notes, updated_at`,
    [
      source,
      nextEnabled,
      nextTimeoutMs,
      nextPageSize,
      nextMaxPages,
      nextIncludeFallback,
      nextPhysicalOnly,
      nextGenaiEnabled,
      nextKeywords,
      nextNotes,
    ],
  )

  return mapFeedConfigRow(res.rows[0])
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

export async function listRecentSyncRuns(
  limit = 15,
  poolOverride?: PgPoolLike,
): Promise<FeedSyncRunSummary[]> {
  const pool = await getPool(poolOverride)
  await ensureSchemaOnPool(pool)
  const clampedLimit = Math.max(1, Math.min(50, Math.floor(limit)))
  const res = await pool.query<SyncRunRow>(
    `SELECT id, source, started_at, fetched_at, status,
            raw_count, filtered_count, upserted_count, expired_count,
            duration_ms, error
     FROM ag_sync_runs
     ORDER BY fetched_at DESC, id DESC
     LIMIT $1`,
    [clampedLimit],
  )
  return res.rows.map((row) => ({
    runId: Number(row.id),
    source: row.source,
    startedAt: toIso(row.started_at),
    fetchedAt: toIso(row.fetched_at),
    status: row.status,
    rawCount: Number(row.raw_count),
    filteredCount: Number(row.filtered_count),
    upsertedCount: Number(row.upserted_count),
    expiredCount: Number(row.expired_count),
    durationMs: Number(row.duration_ms),
    ...(row.error ? { error: row.error } : {}),
  }))
}

interface AdminVenueRow {
  id: string | number
  venue_key: string
  name: string
  street_address: string | null
  postal_code: string | null
  municipality: string | null
  district: string | null
  lat: number | string | null
  lon: number | string | null
  geo_confidence: GeoConfidence
  source_ref: string | null
  verified_manually: boolean
  active_event_count: string | number
  updated_at: Date | string
}

export async function listAdminVenues(
  filter: 'needs-review' | 'verified' | 'all' = 'needs-review',
  limit = 60,
  poolOverride?: PgPoolLike,
): Promise<AdminVenueRecord[]> {
  const pool = await getPool(poolOverride)
  await ensureSchemaOnPool(pool)

  const whereClause =
    filter === 'needs-review'
      ? `v.geo_confidence IN ('unverified', 'municipality-fallback')`
      : filter === 'verified'
        ? `v.verified_manually = TRUE`
        : 'TRUE'

  const clampedLimit = Math.max(1, Math.min(200, Math.floor(limit)))
  const res = await pool.query<AdminVenueRow>(
    `SELECT v.id, v.venue_key, v.name, v.street_address, v.postal_code,
            v.municipality, v.district, v.lat, v.lon, v.geo_confidence,
            v.source_ref, v.verified_manually, v.updated_at,
            COUNT(e.id) FILTER (
              WHERE e.is_active = TRUE
                AND COALESCE(e.recurrence_end, e.end_time, e.start_time) >= NOW()
            ) AS active_event_count
     FROM ag_venues v
     LEFT JOIN ag_events e ON e.venue_id = v.id
     WHERE ${whereClause}
     GROUP BY v.id
     ORDER BY
       CASE v.geo_confidence
         WHEN 'unverified' THEN 1
         WHEN 'municipality-fallback' THEN 2
         ELSE 3
       END,
       active_event_count DESC,
       v.name ASC
     LIMIT $1`,
    [clampedLimit],
  )

  return res.rows.map((row) => ({
    id: Number(row.id),
    venueKey: row.venue_key,
    name: row.name,
    streetAddress: row.street_address,
    postalCode: row.postal_code,
    municipality: row.municipality,
    district: row.district,
    lat: toNullableNumber(row.lat),
    lon: toNullableNumber(row.lon),
    geoConfidence: row.geo_confidence,
    sourceRef: row.source_ref,
    verifiedManually: Boolean(row.verified_manually),
    activeEventCount: Number(row.active_event_count),
    updatedAt: toIso(row.updated_at),
  }))
}

export async function updateAdminVenue(
  venueId: number,
  input: UpdateAdminVenueInput,
  poolOverride?: PgPoolLike,
): Promise<AdminVenueRecord> {
  if (!Number.isSafeInteger(venueId) || venueId <= 0) {
    throw new Error('Virheellinen paikan tunniste (id).')
  }

  const pool = await getPool(poolOverride)
  await ensureSchemaOnPool(pool)

  const existingRes = await pool.query<AdminVenueRow>(
    `SELECT id, venue_key, name, street_address, postal_code, municipality,
            district, lat, lon, geo_confidence, source_ref, verified_manually,
            0 AS active_event_count, updated_at
     FROM ag_venues
     WHERE id = $1
     LIMIT 1`,
    [venueId],
  )
  const existing = existingRes.rows[0]
  if (!existing) {
    throw new Error(`Paikkaa #${venueId} ei löytynyt.`)
  }

  const nextName =
    typeof input.name === 'string' && input.name.trim()
      ? input.name.trim()
      : existing.name
  const nextStreet =
    input.streetAddress !== undefined
      ? input.streetAddress?.trim() || null
      : existing.street_address
  const nextPostal =
    input.postalCode !== undefined
      ? input.postalCode?.replace(/\s+/g, '').trim() || null
      : existing.postal_code
  if (nextPostal && !/^\d{5}$/.test(nextPostal)) {
    throw new Error('Postinumeron tulee olla 5 numeroa (esim. 00260).')
  }

  const rawMunicipality =
    input.municipality !== undefined
      ? input.municipality?.trim() || null
      : existing.municipality
  const normalizedPks = normalizePksMunicipality(rawMunicipality)
  const nextMunicipality = normalizedPks ?? rawMunicipality

  const nextDistrict =
    input.district !== undefined
      ? input.district?.trim() || null
      : existing.district

  const nextLat =
    input.lat !== undefined ? input.lat : toNullableNumber(existing.lat)
  const nextLon =
    input.lon !== undefined ? input.lon : toNullableNumber(existing.lon)

  let nextGeoConfidence: GeoConfidence = existing.geo_confidence
  if (nextLat !== null || nextLon !== null) {
    const check = validatePksCoordinates(nextLat, nextLon, normalizedPks)
    if (!check.valid) {
      throw new Error(
        `Koordinaatit eivät läpäisseet determinististä PKS-/kuntavalidointia (${check.reason ?? 'invalid'}). Tarkista leveys- ja pituusaste sekä kunta.`,
      )
    }
    nextGeoConfidence = 'exact'
  } else {
    nextGeoConfidence = 'unverified'
  }

  const nextVerified =
    typeof input.verifiedManually === 'boolean'
      ? input.verifiedManually
      : true

  const updated = await pool.query<AdminVenueRow>(
    `UPDATE ag_venues
     SET name = $2,
         street_address = $3,
         postal_code = $4,
         municipality = $5,
         district = $6,
         lat = $7,
         lon = $8,
         geo_confidence = $9,
         verified_manually = $10,
         updated_at = NOW()
     WHERE id = $1
     RETURNING id, venue_key, name, street_address, postal_code, municipality,
               district, lat, lon, geo_confidence, source_ref, verified_manually,
               0 AS active_event_count, updated_at`,
    [
      venueId,
      nextName,
      nextStreet,
      nextPostal,
      nextMunicipality,
      nextDistrict,
      nextLat,
      nextLon,
      nextGeoConfidence,
      nextVerified,
    ],
  )

  const row = updated.rows[0]
  return {
    id: Number(row.id),
    venueKey: row.venue_key,
    name: row.name,
    streetAddress: row.street_address,
    postalCode: row.postal_code,
    municipality: row.municipality,
    district: row.district,
    lat: toNullableNumber(row.lat),
    lon: toNullableNumber(row.lon),
    geoConfidence: row.geo_confidence,
    sourceRef: row.source_ref,
    verifiedManually: Boolean(row.verified_manually),
    activeEventCount: 0,
    updatedAt: toIso(row.updated_at),
  }
}

interface AdminEventRow {
  id: string
  source: FeedSourceId
  title: string
  start_time: Date | string
  is_active: boolean
  content_category: ContentCategory
  classification_method: ClassificationMethod
  classification_reason: string | null
  venue_name: string
  municipality: string | null
  geo_confidence: GeoConfidence
}

export async function listAdminEventsForModeration(
  options: {
    q?: string
    includeInactive?: boolean
    limit?: number
  } = {},
  poolOverride?: PgPoolLike,
): Promise<AdminEventModerationRecord[]> {
  const pool = await getPool(poolOverride)
  await ensureSchemaOnPool(pool)

  const clauses: string[] = []
  const params: unknown[] = []
  if (!options.includeInactive) {
    clauses.push('e.is_active = TRUE')
  }
  const q = options.q?.trim()
  if (q) {
    params.push(`%${q}%`)
    clauses.push(`(e.title ILIKE $${params.length} OR v.name ILIKE $${params.length})`)
  }
  const limit = Math.max(1, Math.min(100, Math.floor(options.limit ?? 30)))
  params.push(limit)

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''
  const res = await pool.query<AdminEventRow>(
    `SELECT e.id, e.source, e.title, e.start_time, e.is_active,
            e.content_category, e.classification_method, e.classification_reason,
            v.name AS venue_name, v.municipality, v.geo_confidence
     FROM ag_events e
     INNER JOIN ag_venues v ON v.id = e.venue_id
     ${whereSql}
     ORDER BY e.is_active DESC, e.updated_at DESC, e.start_time ASC
     LIMIT $${params.length}`,
    params,
  )

  return res.rows.map((row) => ({
    id: row.id,
    source: row.source,
    title: row.title,
    startTime: toIso(row.start_time),
    isActive: Boolean(row.is_active),
    contentCategory:
      row.content_category === 'tuki-ja-mielenterveys'
        ? 'tuki-ja-mielenterveys'
        : 'perhe-ja-harrastus',
    classificationMethod: row.classification_method,
    classificationReason: row.classification_reason,
    venueName: row.venue_name,
    municipality: row.municipality,
    geoConfidence: row.geo_confidence,
  }))
}

export async function moderateAdminEvent(
  eventId: string,
  patch: {
    isActive?: boolean
    contentCategory?: ContentCategory
    reason?: string
  },
  poolOverride?: PgPoolLike,
): Promise<AdminEventModerationRecord> {
  const cleanId = eventId.trim()
  if (!cleanId) throw new Error('Tapahtuman tunniste puuttuu.')

  const pool = await getPool(poolOverride)
  await ensureSchemaOnPool(pool)

  const updates: string[] = ['updated_at = NOW()']
  const params: unknown[] = [cleanId]

  if (typeof patch.isActive === 'boolean') {
    params.push(patch.isActive)
    updates.push(`is_active = $${params.length}`)
  }
  if (
    patch.contentCategory === 'perhe-ja-harrastus' ||
    patch.contentCategory === 'tuki-ja-mielenterveys'
  ) {
    params.push(patch.contentCategory)
    updates.push(`content_category = $${params.length}`)
    params.push('deterministic')
    updates.push(`classification_method = $${params.length}`)
    params.push(
      patch.reason?.trim() ||
        `Ylläpitäjän manuaalinen kategoria (${patch.contentCategory})`,
    )
    updates.push(`classification_reason = $${params.length}`)
  }

  const res = await pool.query<AdminEventRow>(
    `UPDATE ag_events e
     SET ${updates.join(', ')}
     FROM ag_venues v
     WHERE e.id = $1 AND v.id = e.venue_id
     RETURNING e.id, e.source, e.title, e.start_time, e.is_active,
               e.content_category, e.classification_method, e.classification_reason,
               v.name AS venue_name, v.municipality, v.geo_confidence`,
    params,
  )

  const row = res.rows[0]
  if (!row) throw new Error(`Tapahtumaa '${cleanId}' ei löytynyt.`)

  return {
    id: row.id,
    source: row.source,
    title: row.title,
    startTime: toIso(row.start_time),
    isActive: Boolean(row.is_active),
    contentCategory:
      row.content_category === 'tuki-ja-mielenterveys'
        ? 'tuki-ja-mielenterveys'
        : 'perhe-ja-harrastus',
    classificationMethod: row.classification_method,
    classificationReason: row.classification_reason,
    venueName: row.venue_name,
    municipality: row.municipality,
    geoConfidence: row.geo_confidence,
  }
}

export async function getSystemHealthSnapshot(
  poolOverride?: PgPoolLike,
): Promise<SystemHealthSnapshot> {
  const pool = await getPool(poolOverride)
  await ensureSchemaOnPool(pool)

  const [eventCountsRes, venueCountsRes, runsRes] = await Promise.all([
    pool.query<{
      source: FeedSourceId
      content_category: ContentCategory
      is_active_upcoming: boolean
      cnt: string | number
    }>(
      `SELECT
         source,
         content_category,
         (is_active = TRUE AND COALESCE(recurrence_end, end_time, start_time) >= NOW()) AS is_active_upcoming,
         COUNT(*) AS cnt
       FROM ag_events
       GROUP BY source, content_category, is_active_upcoming`,
    ),
    pool.query<{
      geo_confidence: GeoConfidence
      verified_manually: boolean
      cnt: string | number
    }>(
      `SELECT geo_confidence, verified_manually, COUNT(*) AS cnt
       FROM ag_venues
       GROUP BY geo_confidence, verified_manually`,
    ),
    listRecentSyncRuns(12, pool),
  ])

  const countsBySource: Record<FeedSourceId, number> = {
    'linked-events': 0,
    lahella: 0,
    seurakunnat: 0,
    'kauniainen-web': 0,
  }
  const countsByCategory: Record<ContentCategory, number> = {
    'perhe-ja-harrastus': 0,
    'tuki-ja-mielenterveys': 0,
  }
  let activeEventsTotal = 0
  let hiddenOrExpiredEventsTotal = 0

  for (const row of eventCountsRes.rows) {
    const count = Number(row.cnt)
    if (row.is_active_upcoming) {
      activeEventsTotal += count
      countsBySource[row.source] = (countsBySource[row.source] ?? 0) + count
      const cat: ContentCategory =
        row.content_category === 'tuki-ja-mielenterveys'
          ? 'tuki-ja-mielenterveys'
          : 'perhe-ja-harrastus'
      countsByCategory[cat] += count
    } else {
      hiddenOrExpiredEventsTotal += count
    }
  }

  const venueGeoCounts = {
    exact: 0,
    municipalityFallback: 0,
    unverified: 0,
    verifiedManually: 0,
  }
  for (const row of venueCountsRes.rows) {
    const count = Number(row.cnt)
    if (row.geo_confidence === 'exact') venueGeoCounts.exact += count
    else if (row.geo_confidence === 'municipality-fallback') {
      venueGeoCounts.municipalityFallback += count
    } else {
      venueGeoCounts.unverified += count
    }
    if (row.verified_manually) venueGeoCounts.verifiedManually += count
  }

  const recentErrors = runsRes
    .filter((r) => r.status !== 'ok' || Boolean(r.error))
    .slice(0, 6)
    .map((r) => ({
      runId: r.runId,
      source: r.source,
      status: r.status,
      fetchedAt: r.fetchedAt,
      error: r.error ?? `Tila: ${r.status}`,
    }))

  const geminiApiKeyConfigured = Boolean(process.env.GEMINI_API_KEY?.trim())
  const geminiClassifierModel =
    process.env.GEMINI_CLASSIFIER_MODEL?.trim() || 'gemini-2.5-flash-lite'

  const alerts: SystemHealthSnapshot['alerts'] = []

  if (!geminiApiKeyConfigured) {
    alerts.push({
      severity: 'warning',
      title: 'GEMINI_API_KEY ei ole asetettu',
      detail:
        'Harmaan alueen ilmoitukset luokitellaan deterministisellä varasäännöllä ja Gemini-tukiapuri toimii sääntöpohjaisessa varatilassa.',
    })
  }
  if (venueGeoCounts.unverified > 0) {
    alerts.push({
      severity: 'warning',
      title: `${venueGeoCounts.unverified} paikkaa vaatii osoite-/koordinaattitarkistuksen (unverified)`,
      detail:
        'Voit korjata ja varmentaa paikan käsin Paikat & moderointi -välilehdellä, jolloin seuraavat synkronoinnit eivät ylikirjoita tietoa.',
    })
  }
  for (const source of ['linked-events', 'lahella', 'seurakunnat'] as const) {
    if (countsBySource[source] === 0) {
      alerts.push({
        severity: 'error',
        title: `Lähteessä '${source}' ei ole aktiivisia tapahtumia`,
        detail:
          'Tarkista syötteen asetukset (onko käytössä?) ja aja manuaalinen synkronointi.',
      })
    }
  }
  if (alerts.length === 0) {
    alerts.push({
      severity: 'ok',
      title: 'Kaikki syötteet ja tietokerros toimivat normaalisti',
      detail: `${activeEventsTotal} aktiivista tapahtumaa kolmesta lähteestä ja ${venueGeoCounts.exact} tarkasti paikannettua paikkaa.`,
    })
  }

  return {
    generatedAt: new Date().toISOString(),
    geminiApiKeyConfigured,
    geminiClassifierModel,
    activeEventsTotal,
    hiddenOrExpiredEventsTotal,
    countsBySource,
    countsByCategory,
    venueGeoCounts,
    recentErrors,
    alerts,
  }
}
