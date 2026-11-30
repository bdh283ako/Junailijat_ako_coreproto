import 'server-only'

import { getSharedPostgresPool } from '../db/pool'
import { ensureAgSchema, type PgPoolLike } from '../db/schema'
import {
  normalizePksMunicipality,
  validatePksCoordinates,
} from './venueNormalizer'
import type { GeoConfidence } from '../types'

const DIGITRANSIT_SEARCH_URL = 'https://api.digitransit.fi/geocoding/v1/search'
const DIGITRANSIT_TIMEOUT_MS = 10_000
const DEFAULT_GEOCODE_BATCH_LIMIT = 25
const MAX_GEOCODE_BATCH_LIMIT = 50

export type GeocodeTier =
  | 'exact-address'
  | 'cleaned-number'
  | 'street-only'
  | 'venue-name'

export type GeocodeAttemptStatus =
  | 'resolved'
  | 'rejected-outside-pks'
  | 'not-found'
  | 'skipped'
  | 'error'

export interface GeocodeLogRecord {
  id: number
  venueId: number
  venueName: string
  inputAddress: string | null
  postalCode: string | null
  municipality: string | null
  provider: 'digitransit'
  matchedTier: GeocodeTier | null
  queryUsed: string | null
  status: GeocodeAttemptStatus
  prevConfidence: GeoConfidence
  newConfidence: GeoConfidence
  lat: number | null
  lon: number | null
  matchedLabel: string | null
  reason: string | null
  createdAt: string
}

export interface GeocodeBatchSummary {
  configured: boolean
  provider: 'digitransit'
  processed: number
  resolved: number
  resolvedByTier: Record<GeocodeTier, number>
  rejectedOutsidePks: number
  notFound: number
  skipped: number
  errors: number
  results: GeocodeLogRecord[]
}

interface CandidateVenueRow {
  id: number
  name: string
  street_address: string | null
  postal_code: string | null
  municipality: string | null
  district: string | null
  geo_confidence: GeoConfidence
}

interface DigitransitFeature {
  geometry?: {
    type?: string
    coordinates?: [number, number]
  }
  properties?: {
    label?: string
    layer?: string
    confidence?: number
    localadmin?: string
    locality?: string
    postalcode?: string
  }
}

interface DigitransitSearchResponse {
  features?: DigitransitFeature[]
}

declare global {
  var __agGeocodeLogTableReady: boolean | undefined
}

export function isDigitransitConfigured(): boolean {
  return Boolean(process.env.DIGITRANSIT_API_KEY?.trim())
}

async function ensureGeocodeLogTable(pool: PgPoolLike): Promise<void> {
  if (globalThis.__agGeocodeLogTableReady) return
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ag_geocode_log (
      id BIGSERIAL PRIMARY KEY,
      venue_id INTEGER NOT NULL,
      venue_name TEXT NOT NULL,
      input_address TEXT,
      postal_code TEXT,
      municipality TEXT,
      provider TEXT NOT NULL DEFAULT 'digitransit',
      matched_tier TEXT,
      query_used TEXT,
      status TEXT NOT NULL,
      prev_confidence TEXT NOT NULL,
      new_confidence TEXT NOT NULL,
      lat DOUBLE PRECISION,
      lon DOUBLE PRECISION,
      matched_label TEXT,
      reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `)
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_ag_geocode_log_created
      ON ag_geocode_log (created_at DESC);
  `)
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_ag_geocode_log_venue
      ON ag_geocode_log (venue_id, created_at DESC);
  `)
  globalThis.__agGeocodeLogTableReady = true
}

/**
 * Finnish postal codes in the Helsinki Capital Region (PKS):
 * Helsinki 00xxx, Vantaa 01xxx, Espoo & Kauniainen 02xxx.
 */
function isNonPksFinnishPostalCode(postalCode: string | null | undefined): boolean {
  if (!postalCode) return false
  const clean = postalCode.trim()
  if (!/^\d{5}$/.test(clean)) return false
  return !/^(00|01|02)/.test(clean)
}

/**
 * Strips staircase letters, apartment numbers, and floor notes from a Finnish street address:
 * e.g. "Konalantie 47 B, 2. kerros" -> "Konalantie 47"
 *      "Toinen linja 4 C" -> "Toinen linja 4"
 *      "Maistraatinportti 4 a" -> "Maistraatinportti 4"
 */
export function stripApartmentAndFloor(streetAddress: string): string {
  let clean = streetAddress
    .replace(/,\s*\d+\.\s*(?:krs|kerros)\b.*$/i, '')
    .replace(/\b\d+\.\s*(?:krs|kerros)\b/gi, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.,;]+$/, '')

  // Keep street name + primary house number (optionally hyphenated range like 12-14), drop stair/apt suffix
  const match = clean.match(/^(.+?\s+\d+(?:\s*-\s*\d+)?)(?:\s+[a-zäöå](?:\s+\d+)?)?$/i)
  if (match) {
    clean = match[1].replace(/\s+/g, ' ').trim()
  }
  return clean
}

/**
 * Deterministically strips house numbers and staircase suffixes to get the street name alone:
 * e.g. "Konalantie 47 B, 2. kerros" -> "Konalantie"
 *      "Petter Wetterin tie 6" -> "Petter Wetterin tie"
 */
export function stripStreetNumber(streetAddress: string): string {
  const withoutFloor = stripApartmentAndFloor(streetAddress)
  const stripped = withoutFloor
    .replace(/\s+\d+(?:\s*-\s*\d+)?(?:\s*[a-zäöå](?:\s+\d+)?)?$/i, '')
    .trim()
    .replace(/[.,;]+$/, '')
  return stripped
}

/**
 * Extracts a likely Finnish street address embedded inside a venue name, e.g.
 * "Aurinkokiven koulun liikuntasalissa, Aurinkokivenkuja 1." -> "Aurinkokivenkuja 1"
 */
function extractEmbeddedStreetFromName(name: string): string | null {
  const match = name.match(
    /([A-ZÅÄÖ][a-zåäöA-ZÅÄÖ\s-]{2,40}(?:katu|tie|kuja|polku|raitti|puisto|tori|linja|väylä|bulevardi|esplanadi|portti|kaari|ranta|rinne|aukio|gatan|vägen|gränden))\s+(\d+(?:\s*[a-zäöå])?)/i,
  )
  if (!match) return null
  return `${match[1].trim()} ${match[2].trim()}`
}

interface PlannedQuery {
  tier: GeocodeTier
  text: string
  layers: string
}

export function buildDigitransitQueryPlan(venue: {
  name: string
  streetAddress: string | null
  postalCode: string | null
  municipality: string | null
}): PlannedQuery[] {
  const city = venue.municipality?.trim() || ''
  const postal = venue.postalCode?.trim() || ''
  const street = venue.streetAddress?.trim() || ''
  const plan: PlannedQuery[] = []
  const seen = new Set<string>()

  const push = (tier: GeocodeTier, text: string, layers: string) => {
    const normalized = text.replace(/\s+/g, ' ').trim()
    if (!normalized) return
    const key = `${tier}::${normalized.toLowerCase()}`
    if (seen.has(key)) return
    seen.add(key)
    plan.push({ tier, text: normalized, layers })
  }

  const localitySuffix = [postal, city].filter(Boolean).join(' ')

  if (street) {
    // Tier 1: exact street + postal + city
    push(
      'exact-address',
      [street, localitySuffix].filter(Boolean).join(', '),
      'address,venue',
    )

    // Tier 2: stripped staircase / floor
    const cleanedNum = stripApartmentAndFloor(street)
    if (cleanedNum && cleanedNum.toLowerCase() !== street.toLowerCase()) {
      push(
        'cleaned-number',
        [cleanedNum, localitySuffix].filter(Boolean).join(', '),
        'address,venue',
      )
    }

    // Tier 3: street name only (house number stripped)
    const streetOnly = stripStreetNumber(street)
    if (streetOnly && streetOnly.length >= 3) {
      if (localitySuffix) {
        push('street-only', `${streetOnly}, ${localitySuffix}`, 'street,address')
      }
      if (city && postal) {
        push('street-only', `${streetOnly}, ${city}`, 'street,address')
      }
    }
  }

  // Tier 4: embedded street in venue name, or venue name + city
  const embeddedStreet = extractEmbeddedStreetFromName(venue.name)
  if (embeddedStreet) {
    push(
      'venue-name',
      [embeddedStreet, localitySuffix || city].filter(Boolean).join(', '),
      'address,street,venue',
    )
    const embeddedStreetOnly = stripStreetNumber(embeddedStreet)
    if (embeddedStreetOnly && city) {
      push('street-only', `${embeddedStreetOnly}, ${city}`, 'street,address')
    }
  }

  const cleanName = venue.name.trim()
  if (cleanName && city && cleanName.toLowerCase() !== city.toLowerCase()) {
    push('venue-name', `${cleanName}, ${city}`, 'venue,address,street')
  }

  return plan
}

async function queryDigitransit(
  text: string,
  layers: string,
  apiKey: string,
): Promise<DigitransitFeature[]> {
  const url = new URL(DIGITRANSIT_SEARCH_URL)
  url.searchParams.set('text', text)
  url.searchParams.set('size', '3')
  url.searchParams.set('layers', layers)
  url.searchParams.set('boundary.country', 'FI')
  url.searchParams.set('boundary.rect.min_lat', '59.95')
  url.searchParams.set('boundary.rect.max_lat', '60.42')
  url.searchParams.set('boundary.rect.min_lon', '24.45')
  url.searchParams.set('boundary.rect.max_lon', '25.28')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), DIGITRANSIT_TIMEOUT_MS)

  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'digitransit-subscription-key': apiKey,
      },
      cache: 'no-store',
      signal: controller.signal,
    })

    if (!res.ok) {
      throw new Error(`Digitransit HTTP ${res.status}`)
    }

    const payload = (await res.json()) as DigitransitSearchResponse
    return Array.isArray(payload.features) ? payload.features : []
  } finally {
    clearTimeout(timeout)
  }
}

async function insertGeocodeLog(
  pool: PgPoolLike,
  entry: Omit<GeocodeLogRecord, 'id' | 'createdAt'>,
): Promise<GeocodeLogRecord> {
  const res = await pool.query<{ id: string; created_at: Date | string }>(
    `
      INSERT INTO ag_geocode_log (
        venue_id,
        venue_name,
        input_address,
        postal_code,
        municipality,
        provider,
        matched_tier,
        query_used,
        status,
        prev_confidence,
        new_confidence,
        lat,
        lon,
        matched_label,
        reason
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
      RETURNING id::text, created_at
    `,
    [
      entry.venueId,
      entry.venueName,
      entry.inputAddress,
      entry.postalCode,
      entry.municipality,
      entry.provider,
      entry.matchedTier,
      entry.queryUsed,
      entry.status,
      entry.prevConfidence,
      entry.newConfidence,
      entry.lat,
      entry.lon,
      entry.matchedLabel,
      entry.reason,
    ],
  )
  const row = res.rows[0]
  return {
    ...entry,
    id: Number(row?.id ?? 0),
    createdAt:
      row?.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row?.created_at ?? new Date().toISOString()),
  }
}

export async function geocodeFallbackVenuesInDb(
  options: { limit?: number; includeUnverified?: boolean } = {},
  poolOverride?: PgPoolLike,
): Promise<GeocodeBatchSummary> {
  const apiKey = process.env.DIGITRANSIT_API_KEY?.trim() || ''
  const summary: GeocodeBatchSummary = {
    configured: Boolean(apiKey),
    provider: 'digitransit',
    processed: 0,
    resolved: 0,
    resolvedByTier: {
      'exact-address': 0,
      'cleaned-number': 0,
      'street-only': 0,
      'venue-name': 0,
    },
    rejectedOutsidePks: 0,
    notFound: 0,
    skipped: 0,
    errors: 0,
    results: [],
  }

  if (!apiKey) {
    return summary
  }

  const pool = poolOverride ?? (await getSharedPostgresPool())
  await ensureAgSchema(pool)
  await ensureGeocodeLogTable(pool)

  const limit = Math.max(
    1,
    Math.min(MAX_GEOCODE_BATCH_LIMIT, Math.floor(options.limit ?? DEFAULT_GEOCODE_BATCH_LIMIT)),
  )
  const includeUnverified = options.includeUnverified !== false

  const confidences = includeUnverified
    ? `('municipality-fallback', 'unverified')`
    : `('municipality-fallback')`

  const candidatesRes = await pool.query<CandidateVenueRow>(
    `
      SELECT v.id, v.name, v.street_address, v.postal_code, v.municipality, v.district, v.geo_confidence
      FROM ag_venues v
      WHERE v.verified_manually = FALSE
        AND v.geo_confidence IN ${confidences}
        AND NOT EXISTS (
          SELECT 1
          FROM ag_geocode_log gl
          WHERE gl.venue_id = v.id
            AND gl.status = 'rejected-outside-pks'
        )
      ORDER BY
        CASE WHEN v.geo_confidence = 'municipality-fallback' THEN 0 ELSE 1 END,
        v.updated_at DESC
      LIMIT $1
    `,
    [limit],
  )

  for (const venue of candidatesRes.rows) {
    summary.processed += 1
    const claimedCity = normalizePksMunicipality(venue.municipality)

    // Guard against obvious non-PKS Finnish postal codes (e.g. 10600 Tammisaari, 05200 Rajamäki, 34870 Visuvesi)
    if (isNonPksFinnishPostalCode(venue.postal_code)) {
      summary.rejectedOutsidePks += 1
      const logged = await insertGeocodeLog(pool, {
        venueId: venue.id,
        venueName: venue.name,
        inputAddress: venue.street_address,
        postalCode: venue.postal_code,
        municipality: venue.municipality,
        provider: 'digitransit',
        matchedTier: null,
        queryUsed: null,
        status: 'rejected-outside-pks',
        prevConfidence: venue.geo_confidence,
        newConfidence: venue.geo_confidence,
        lat: null,
        lon: null,
        matchedLabel: null,
        reason: `Postinumero ${venue.postal_code} ei kuulu PKS-alueelle (00xxx–02xxx).`,
      })
      summary.results.push(logged)
      continue
    }

    const queryPlan = buildDigitransitQueryPlan({
      name: venue.name,
      streetAddress: venue.street_address,
      postalCode: venue.postal_code,
      municipality: claimedCity ?? venue.municipality,
    })

    if (queryPlan.length === 0) {
      summary.skipped += 1
      const logged = await insertGeocodeLog(pool, {
        venueId: venue.id,
        venueName: venue.name,
        inputAddress: venue.street_address,
        postalCode: venue.postal_code,
        municipality: venue.municipality,
        provider: 'digitransit',
        matchedTier: null,
        queryUsed: null,
        status: 'skipped',
        prevConfidence: venue.geo_confidence,
        newConfidence: venue.geo_confidence,
        lat: null,
        lon: null,
        matchedLabel: null,
        reason: 'Ei katuosoitetta tai hakukelpoista nimeä.',
      })
      summary.results.push(logged)
      continue
    }

    let matched: {
      tier: GeocodeTier
      queryUsed: string
      lat: number
      lon: number
      label: string | null
      district: string | null
    } | null = null
    let lastError: string | null = null
    let lastQuery: string | null = null

    for (const step of queryPlan) {
      lastQuery = step.text
      try {
        const features = await queryDigitransit(step.text, step.layers, apiKey)
        for (const feat of features) {
          const coords = feat.geometry?.coordinates
          if (!Array.isArray(coords) || coords.length < 2) continue
          const lon = Number(coords[0])
          const lat = Number(coords[1])
          const confidence = feat.properties?.confidence ?? 0
          // Require decent Pelias confidence so generic city centers are not mistaken for streets
          const minConfidence = step.tier === 'street-only' || step.tier === 'venue-name' ? 0.55 : 0.65
          if (confidence > 0 && confidence < minConfidence) continue

          const validation = validatePksCoordinates(lat, lon, claimedCity)
          if (!validation.valid) continue

          matched = {
            tier: step.tier,
            queryUsed: step.text,
            lat,
            lon,
            label: feat.properties?.label ?? null,
            district: validation.nearestArea?.name ?? venue.district ?? null,
          }
          break
        }
        if (matched) break
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Digitransit-hakuvirhe'
        break
      }
    }

    if (matched) {
      await pool.query(
        `
          UPDATE ag_venues
          SET lat = $2,
              lon = $3,
              district = COALESCE($4, district),
              geo_confidence = 'exact',
              updated_at = NOW()
          WHERE id = $1 AND verified_manually = FALSE
        `,
        [venue.id, matched.lat, matched.lon, matched.district],
      )
      summary.resolved += 1
      summary.resolvedByTier[matched.tier] += 1
      const logged = await insertGeocodeLog(pool, {
        venueId: venue.id,
        venueName: venue.name,
        inputAddress: venue.street_address,
        postalCode: venue.postal_code,
        municipality: venue.municipality,
        provider: 'digitransit',
        matchedTier: matched.tier,
        queryUsed: matched.queryUsed,
        status: 'resolved',
        prevConfidence: venue.geo_confidence,
        newConfidence: 'exact',
        lat: matched.lat,
        lon: matched.lon,
        matchedLabel: matched.label,
        reason:
          matched.tier === 'street-only'
            ? 'Osui kadunnimellä (katunumero leikattu pois).'
            : matched.tier === 'cleaned-number'
              ? 'Osui siivotulla katunumerolla (rappu/kerros poistettu).'
              : matched.tier === 'venue-name'
                ? 'Osui paikannimellä / nimen osoitteella.'
                : 'Osui tarkalla osoitteella.',
      })
      summary.results.push(logged)
    } else if (lastError) {
      summary.errors += 1
      const logged = await insertGeocodeLog(pool, {
        venueId: venue.id,
        venueName: venue.name,
        inputAddress: venue.street_address,
        postalCode: venue.postal_code,
        municipality: venue.municipality,
        provider: 'digitransit',
        matchedTier: null,
        queryUsed: lastQuery,
        status: 'error',
        prevConfidence: venue.geo_confidence,
        newConfidence: venue.geo_confidence,
        lat: null,
        lon: null,
        matchedLabel: null,
        reason: lastError,
      })
      summary.results.push(logged)
    } else {
      summary.notFound += 1
      const logged = await insertGeocodeLog(pool, {
        venueId: venue.id,
        venueName: venue.name,
        inputAddress: venue.street_address,
        postalCode: venue.postal_code,
        municipality: venue.municipality,
        provider: 'digitransit',
        matchedTier: null,
        queryUsed: lastQuery,
        status: 'not-found',
        prevConfidence: venue.geo_confidence,
        newConfidence: venue.geo_confidence,
        lat: null,
        lon: null,
        matchedLabel: null,
        reason: 'Digitransit ei löytänyt PKS-rajoihin sopivaa osoitetta tai katua.',
      })
      summary.results.push(logged)
    }
  }

  return summary
}

export async function listGeocodeLog(
  limit = 100,
  poolOverride?: PgPoolLike,
): Promise<GeocodeLogRecord[]> {
  const pool = poolOverride ?? (await getSharedPostgresPool())
  await ensureAgSchema(pool)
  await ensureGeocodeLogTable(pool)

  const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)))
  const res = await pool.query<{
    id: string
    venue_id: number
    venue_name: string
    input_address: string | null
    postal_code: string | null
    municipality: string | null
    provider: string
    matched_tier: GeocodeTier | null
    query_used: string | null
    status: GeocodeAttemptStatus
    prev_confidence: GeoConfidence
    new_confidence: GeoConfidence
    lat: number | null
    lon: number | null
    matched_label: string | null
    reason: string | null
    created_at: Date | string
  }>(
    `
      SELECT id::text, venue_id, venue_name, input_address, postal_code, municipality,
             provider, matched_tier, query_used, status, prev_confidence, new_confidence,
             lat, lon, matched_label, reason, created_at
      FROM ag_geocode_log
      ORDER BY created_at DESC, id DESC
      LIMIT $1
    `,
    [safeLimit],
  )

  return res.rows.map((r) => ({
    id: Number(r.id),
    venueId: r.venue_id,
    venueName: r.venue_name,
    inputAddress: r.input_address,
    postalCode: r.postal_code,
    municipality: r.municipality,
    provider: 'digitransit',
    matchedTier: r.matched_tier,
    queryUsed: r.query_used,
    status: r.status,
    prevConfidence: r.prev_confidence,
    newConfidence: r.new_confidence,
    lat: r.lat,
    lon: r.lon,
    matchedLabel: r.matched_label,
    reason: r.reason,
    createdAt:
      r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
  }))
}

function csvEscape(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  const str = String(value)
  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function formatGeocodeLogAsCsv(rows: readonly GeocodeLogRecord[]): string {
  const header = [
    'id',
    'created_at',
    'venue_id',
    'venue_name',
    'input_address',
    'postal_code',
    'municipality',
    'provider',
    'status',
    'matched_tier',
    'query_used',
    'prev_confidence',
    'new_confidence',
    'lat',
    'lon',
    'matched_label',
    'reason',
  ].join(',')

  const lines = rows.map((r) =>
    [
      r.id,
      r.createdAt,
      r.venueId,
      r.venueName,
      r.inputAddress,
      r.postalCode,
      r.municipality,
      r.provider,
      r.status,
      r.matchedTier,
      r.queryUsed,
      r.prevConfidence,
      r.newConfidence,
      r.lat,
      r.lon,
      r.matchedLabel,
      r.reason,
    ]
      .map(csvEscape)
      .join(','),
  )

  return `\uFEFF${[header, ...lines].join('\r\n')}\r\n`
}
