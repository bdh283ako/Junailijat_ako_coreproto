import { getSharedPostgresPool } from './db/pool'
import type { PgPoolLike } from './db/schema'
import {
  CAPITAL_REGION_PARISHES,
  haversineDistanceKm,
  normalizeOrganizerKey,
  type FavoriteOrganizerRecord,
  type OrganizerKind,
  type OrganizerSummary,
} from './organizers-directory'

let schemaEnsured = false

export async function ensureFavoriteOrganizersSchema(pool: PgPoolLike): Promise<void> {
  if (schemaEnsured) return
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ag_favorite_organizers (
      user_id TEXT NOT NULL,
      organizer_key TEXT NOT NULL,
      organizer_name TEXT NOT NULL,
      organizer_kind TEXT NOT NULL DEFAULT 'seurakunta',
      municipality TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, organizer_key)
    );
  `)
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_ag_favorite_organizers_user
      ON ag_favorite_organizers (user_id, created_at DESC);
  `)
  schemaEnsured = true
}

export async function listUserFavoriteOrganizers(
  userId: string,
): Promise<FavoriteOrganizerRecord[]> {
  const pool = await getSharedPostgresPool()
  await ensureFavoriteOrganizersSchema(pool)

  const res = await pool.query<{
    organizer_key: string
    organizer_name: string
    organizer_kind: string
    municipality: string | null
    created_at: string | Date
  }>(
    `SELECT organizer_key, organizer_name, organizer_kind, municipality, created_at
     FROM ag_favorite_organizers
     WHERE user_id = $1
     ORDER BY created_at DESC`,
    [userId],
  )

  return res.rows.map((row) => ({
    organizerKey: row.organizer_key,
    organizerName: row.organizer_name,
    organizerKind: row.organizer_kind === 'seurakunta' ? 'seurakunta' : 'organizer',
    municipality: row.municipality,
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  }))
}

export async function setUserFavoriteOrganizer(params: {
  userId: string
  organizerKey: string
  organizerName: string
  organizerKind: OrganizerKind
  municipality?: string | null
  favorite: boolean
}): Promise<FavoriteOrganizerRecord[]> {
  const pool = await getSharedPostgresPool()
  await ensureFavoriteOrganizersSchema(pool)

  if (params.favorite) {
    await pool.query(
      `INSERT INTO ag_favorite_organizers (
         user_id, organizer_key, organizer_name, organizer_kind, municipality
       ) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id, organizer_key) DO UPDATE SET
         organizer_name = EXCLUDED.organizer_name,
         organizer_kind = EXCLUDED.organizer_kind,
         municipality = COALESCE(EXCLUDED.municipality, ag_favorite_organizers.municipality)`,
      [
        params.userId,
        params.organizerKey,
        params.organizerName,
        params.organizerKind,
        params.municipality ?? null,
      ],
    )
  } else {
    await pool.query(
      `DELETE FROM ag_favorite_organizers WHERE user_id = $1 AND organizer_key = $2`,
      [params.userId, params.organizerKey],
    )
  }

  return listUserFavoriteOrganizers(params.userId)
}

interface LiveOrganizerStatsRow {
  organizer_name: string
  organizer_url: string | null
  municipality: string | null
  event_count: string | number
  avg_lat: number | null
  avg_lon: number | null
}

/**
 * Returns the distance-sorted Capital Region parish directory enriched with live
 * upcoming event counts from `ag_events` and the user's favorite flags.
 */
export async function listEnrichedParishes(params: {
  lat?: number | null
  lon?: number | null
  maxDistanceKm?: number | null
  favoriteKeys: ReadonlySet<string>
}): Promise<{ nearbyParishes: OrganizerSummary[]; allParishes: OrganizerSummary[] }> {
  const liveByKey = new Map<
    string,
    { count: number; url: string | null; lat: number | null; lon: number | null; name: string; municipality: string | null }
  >()

  try {
    const pool = await getSharedPostgresPool()
    const res = await pool.query<LiveOrganizerStatsRow>(`
      SELECT
        e.organizer_name,
        MAX(e.organizer_url) AS organizer_url,
        MAX(v.municipality) AS municipality,
        COUNT(*) AS event_count,
        AVG(v.lat) AS avg_lat,
        AVG(v.lon) AS avg_lon
      FROM ag_events e
      LEFT JOIN ag_venues v ON v.id = e.venue_id
      WHERE e.source IN ('seurakunnat', 'karo-eventpulse')
        AND e.organizer_name IS NOT NULL
        AND e.duplicate_of_id IS NULL
        AND e.start_time >= NOW() - INTERVAL '2 hours'
      GROUP BY e.organizer_name
    `)

    for (const row of res.rows) {
      const name = row.organizer_name.trim()
      if (!name) continue
      const key = normalizeOrganizerKey(name, 'seurakunta')
      const count = Number(row.event_count) || 0
      const existing = liveByKey.get(key)
      liveByKey.set(key, {
        count: (existing?.count ?? 0) + count,
        url: row.organizer_url ?? existing?.url ?? null,
        lat: typeof row.avg_lat === 'number' && Number.isFinite(row.avg_lat) ? row.avg_lat : (existing?.lat ?? null),
        lon: typeof row.avg_lon === 'number' && Number.isFinite(row.avg_lon) ? row.avg_lon : (existing?.lon ?? null),
        name,
        municipality: row.municipality ?? existing?.municipality ?? null,
      })
    }
  } catch {
    // Graceful fallback to curated parish directory if ag_events is not initialized yet
  }

  const hasCoords =
    typeof params.lat === 'number' &&
    Number.isFinite(params.lat) &&
    typeof params.lon === 'number' &&
    Number.isFinite(params.lon)

  const seenKeys = new Set<string>()
  const allParishes: OrganizerSummary[] = []

  for (const entry of CAPITAL_REGION_PARISHES) {
    seenKeys.add(entry.organizerKey)
    const live = liveByKey.get(entry.organizerKey)
    const distanceKm = hasCoords
      ? haversineDistanceKm(params.lat as number, params.lon as number, entry.lat, entry.lon)
      : null
    allParishes.push({
      organizerKey: entry.organizerKey,
      organizerName: entry.name,
      organizerKind: 'seurakunta',
      municipality: entry.municipality,
      district: entry.district,
      url: live?.url ?? entry.url,
      lat: entry.lat,
      lon: entry.lon,
      distanceKm,
      upcomingEventCount: live?.count ?? 0,
      isFavorite: params.favoriteKeys.has(entry.organizerKey),
    })
  }

  // Include any additional live parish organizer names not in the static directory
  for (const [key, live] of liveByKey.entries()) {
    if (seenKeys.has(key)) continue
    const distanceKm =
      hasCoords && live.lat !== null && live.lon !== null
        ? haversineDistanceKm(params.lat as number, params.lon as number, live.lat, live.lon)
        : null
    allParishes.push({
      organizerKey: key,
      organizerName: live.name,
      organizerKind: 'seurakunta',
      municipality: live.municipality,
      district: null,
      url: live.url,
      lat: live.lat,
      lon: live.lon,
      distanceKm,
      upcomingEventCount: live.count,
      isFavorite: params.favoriteKeys.has(key),
    })
  }

  allParishes.sort((a, b) => {
    const distA = a.distanceKm ?? 999
    const distB = b.distanceKm ?? 999
    if (distA !== distB) return distA - distB
    return a.organizerName.localeCompare(b.organizerName, 'fi')
  })

  const maxKm =
    typeof params.maxDistanceKm === 'number' && Number.isFinite(params.maxDistanceKm) && params.maxDistanceKm > 0
      ? params.maxDistanceKm
      : null

  const nearbyParishes =
    hasCoords && maxKm !== null
      ? allParishes.filter(
          (p) => p.distanceKm !== null && p.distanceKm !== undefined && p.distanceKm <= maxKm,
        )
      : allParishes

  return { nearbyParishes, allParishes }
}
