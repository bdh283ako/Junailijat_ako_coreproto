import 'server-only'

import { KAINUU_MUNICIPALITIES } from '../regions'
import { getSharedPostgresPool } from './pool'

declare global {
  var __agEuPrivacySchemaReady: boolean | undefined
}

const KAINUU_CITY_SET = new Set<string>(KAINUU_MUNICIPALITIES.map((c) => c.toLowerCase()))

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function resolveRegionIdFromCity(city: string): 'pks' | 'kajaani' {
  const normalized = city.trim().toLowerCase()
  if (normalized && KAINUU_CITY_SET.has(normalized)) return 'kajaani'
  return 'pks'
}

/**
 * Additive EU-sovereignty & GDPR Art. 25/32 schema alongside Payload's `users` table:
 * - `ag_family_directory`: SQL-indexed discoverability flag + coarse area ONLY (no exact PII).
 * - `ag_family_private_pii`: isolated vault for exact location/coordinates & co-parent contacts.
 * Both tables enforce `REFERENCES users(id) ON DELETE CASCADE` so GDPR Art. 17 erasure
 * automatically cascades at the database engine level.
 */
export async function ensureEuPrivacyTables(): Promise<void> {
  if (globalThis.__agEuPrivacySchemaReady) return
  const pool = await getSharedPostgresPool()

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ag_family_directory (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      discoverable BOOLEAN NOT NULL DEFAULT true,
      home_city TEXT,
      coarse_area TEXT,
      region_id TEXT NOT NULL DEFAULT 'pks',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `)

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_ag_family_directory_discoverable
      ON ag_family_directory (region_id, home_city)
      WHERE discoverable = true;
  `)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ag_family_private_pii (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      exact_location_json JSONB,
      co_parents_json JSONB,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `)

  // Idempotentti backfill olemassa oleville users.family_profile -riveille
  await pool
    .query(`
      INSERT INTO ag_family_directory (user_id, discoverable, home_city, coarse_area, region_id, updated_at)
      SELECT
        u.id,
        CASE
          WHEN LOWER(COALESCE(u.family_profile->'privacy'->>'discoverable', 'true')) = 'false' THEN false
          ELSE true
        END,
        NULLIF(LEFT(BTRIM(COALESCE(u.family_profile->>'homeCity', '')), 60), ''),
        NULLIF(LEFT(BTRIM(COALESCE(u.family_profile->>'area', '')), 80), ''),
        CASE
          WHEN LOWER(BTRIM(COALESCE(u.family_profile->>'homeCity', ''))) IN (
            'kajaani', 'sotkamo', 'paltamo', 'kuhmo', 'suomussalmi', 'hyrynsalmi', 'puolanka', 'ristijärvi'
          ) THEN 'kajaani'
          ELSE 'pks'
        END,
        NOW()
      FROM users u
      WHERE u.family_profile IS NOT NULL
      ON CONFLICT (user_id) DO NOTHING;
    `)
    .catch((err) => {
      console.warn('[eu-privacy-schema] Backfill ag_family_directory warning:', err)
    })

  await pool
    .query(`
      INSERT INTO ag_family_private_pii (user_id, exact_location_json, co_parents_json, updated_at)
      SELECT
        u.id,
        CASE
          WHEN jsonb_typeof(u.family_profile->'exactLocation') = 'object' THEN u.family_profile->'exactLocation'
          ELSE NULL
        END,
        CASE
          WHEN jsonb_typeof(u.family_profile->'coParents') = 'array' THEN u.family_profile->'coParents'
          ELSE NULL
        END,
        NOW()
      FROM users u
      WHERE u.family_profile IS NOT NULL
      ON CONFLICT (user_id) DO NOTHING;
    `)
    .catch((err) => {
      console.warn('[eu-privacy-schema] Backfill ag_family_private_pii warning:', err)
    })

  globalThis.__agEuPrivacySchemaReady = true
}

/**
 * Synchronizes SQL-level discovery flags and isolated private PII vault
 * whenever a family profile is updated via `PUT /api/family-profile`.
 */
export async function syncFamilyPrivacyTables(
  userId: number,
  rawFamilyProfile: unknown,
): Promise<void> {
  if (!Number.isInteger(userId) || userId <= 0) return
  await ensureEuPrivacyTables()

  const profile = isRecord(rawFamilyProfile) ? rawFamilyProfile : {}
  const privacy = isRecord(profile.privacy) ? profile.privacy : {}
  const discoverable = privacy.discoverable !== false
  const homeCity = typeof profile.homeCity === 'string' ? profile.homeCity.trim().slice(0, 60) : null
  const coarseArea = typeof profile.area === 'string' ? profile.area.trim().slice(0, 80) : null
  const regionId = resolveRegionIdFromCity(homeCity ?? '')

  const exactLocation = isRecord(profile.exactLocation) ? profile.exactLocation : null
  const coParents = Array.isArray(profile.coParents) ? profile.coParents : null

  const pool = await getSharedPostgresPool()
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(
      `
        INSERT INTO ag_family_directory (user_id, discoverable, home_city, coarse_area, region_id, updated_at)
        VALUES ($1, $2, $3, $4, $5, NOW())
        ON CONFLICT (user_id)
        DO UPDATE SET
          discoverable = EXCLUDED.discoverable,
          home_city = EXCLUDED.home_city,
          coarse_area = EXCLUDED.coarse_area,
          region_id = EXCLUDED.region_id,
          updated_at = NOW()
      `,
      [userId, discoverable, homeCity, coarseArea, regionId],
    )
    await client.query(
      `
        INSERT INTO ag_family_private_pii (user_id, exact_location_json, co_parents_json, updated_at)
        VALUES ($1, $2::jsonb, $3::jsonb, NOW())
        ON CONFLICT (user_id)
        DO UPDATE SET
          exact_location_json = EXCLUDED.exact_location_json,
          co_parents_json = EXCLUDED.co_parents_json,
          updated_at = NOW()
      `,
      [
        userId,
        exactLocation ? JSON.stringify(exactLocation) : null,
        coParents ? JSON.stringify(coParents) : null,
      ],
    )
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    throw err
  } finally {
    client.release()
  }
}

/**
 * Returns user IDs explicitly marked `discoverable = false` at the SQL index level.
 */
export async function getNonDiscoverableUserIdSet(): Promise<Set<string>> {
  try {
    await ensureEuPrivacyTables()
    const pool = await getSharedPostgresPool()
    const res = await pool.query<{ user_id: number }>(
      `SELECT user_id FROM ag_family_directory WHERE discoverable = false`,
    )
    return new Set(res.rows.map((r) => String(r.user_id)))
  } catch {
    return new Set<string>()
  }
}

/**
 * Atomic transactional GDPR Art. 17 cleanup of all user-scoped `ag_*` Postgres tables.
 * Uses savepoints so non-existent optional tables do not abort the transaction.
 */
export async function purgeUserAgDataTransactional(userIdStr: string): Promise<string[]> {
  const warnings: string[] = []
  const pool = await getSharedPostgresPool()
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const numericId = Number.parseInt(userIdStr, 10)
    const statements: Array<[string, string, unknown[]]> = [
      ['ag_ai_chat_usage', `DELETE FROM ag_ai_chat_usage WHERE user_id = $1`, [userIdStr]],
      ['ag_ai_nickname_usage', `DELETE FROM ag_ai_nickname_usage WHERE user_id = $1`, [userIdStr]],
      ['ag_ai_consents', `DELETE FROM ag_ai_consents WHERE user_id = $1`, [userIdStr]],
      ['ag_email_log', `DELETE FROM ag_email_log WHERE user_id = $1`, [userIdStr]],
      ['ag_favorite_organizers', `DELETE FROM ag_favorite_organizers WHERE user_id = $1`, [userIdStr]],
    ]
    if (Number.isInteger(numericId) && numericId > 0) {
      statements.push(
        ['ag_family_directory', `DELETE FROM ag_family_directory WHERE user_id = $1`, [numericId]],
        ['ag_family_private_pii', `DELETE FROM ag_family_private_pii WHERE user_id = $1`, [numericId]],
      )
    }

    for (const [tableName, sql, params] of statements) {
      await client.query(`SAVEPOINT sp_${tableName}`)
      try {
        await client.query(sql, params)
        await client.query(`RELEASE SAVEPOINT sp_${tableName}`)
      } catch (err) {
        await client.query(`ROLLBACK TO SAVEPOINT sp_${tableName}`)
        const msg = err instanceof Error ? err.message : String(err)
        if (!/does not exist/i.test(msg)) {
          console.error(`[eu-privacy-schema] Failed to purge ${tableName}:`, err)
          warnings.push(tableName)
        }
      }
    }

    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    console.error('[eu-privacy-schema] Transactional AG purge failed:', err)
    warnings.push('ag_transaction')
  } finally {
    client.release()
  }
  return warnings
}
