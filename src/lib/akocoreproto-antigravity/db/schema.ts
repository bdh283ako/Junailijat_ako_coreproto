export interface PgQueryResult<T = Record<string, unknown>> {
  rows: T[]
  rowCount: number | null
}

export interface PgQueryable {
  query<T = Record<string, unknown>>(
    text: string,
    values?: readonly unknown[],
  ): Promise<PgQueryResult<T>>
}

export interface PgClientLike extends PgQueryable {
  release(err?: Error | boolean): void
}

export interface PgPoolLike extends PgQueryable {
  connect(): Promise<PgClientLike>
}

/**
 * Idempotent DDL statements mirroring `docs/sql/001_akocoreproto_antigravity_schema.sql`.
 * Kept inline so serverless deployments (e.g. Vercel) never depend on tracing `docs/sql/` at runtime.
 */
export const AG_SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS ag_venues (
    id BIGSERIAL PRIMARY KEY,
    venue_key TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    street_address TEXT,
    postal_code TEXT,
    municipality TEXT,
    district TEXT,
    lat DOUBLE PRECISION,
    lon DOUBLE PRECISION,
    geo_confidence TEXT NOT NULL
      CHECK (geo_confidence IN ('exact', 'municipality-fallback', 'unverified')),
    source_ref TEXT,
    verified_manually BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ag_venues_municipality_confidence
    ON ag_venues (municipality, geo_confidence)`,
  `CREATE INDEX IF NOT EXISTS idx_ag_venues_verified_manually
    ON ag_venues (verified_manually)
    WHERE verified_manually = TRUE`,
  `CREATE TABLE IF NOT EXISTS ag_sync_runs (
    id BIGSERIAL PRIMARY KEY,
    source TEXT NOT NULL
      CHECK (source IN ('linked-events', 'lahella', 'kauniainen-web', 'seurakunnat')),
    started_at TIMESTAMPTZ NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL
      CHECK (status IN ('ok', 'partial', 'error')),
    raw_count INTEGER NOT NULL DEFAULT 0 CHECK (raw_count >= 0),
    filtered_count INTEGER NOT NULL DEFAULT 0 CHECK (filtered_count >= 0),
    upserted_count INTEGER NOT NULL DEFAULT 0 CHECK (upserted_count >= 0),
    expired_count INTEGER NOT NULL DEFAULT 0 CHECK (expired_count >= 0),
    duration_ms INTEGER NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ag_sync_runs_source_fetched_at
    ON ag_sync_runs (source, fetched_at DESC, id DESC)`,
  `CREATE TABLE IF NOT EXISTS ag_events (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL
      CHECK (source IN ('linked-events', 'lahella', 'kauniainen-web', 'seurakunnat')),
    source_id TEXT NOT NULL,
    venue_id BIGINT NOT NULL REFERENCES ag_venues (id) ON DELETE RESTRICT,
    title TEXT NOT NULL,
    description TEXT,
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ,
    recurrence_end TIMESTAMPTZ,
    age_group TEXT NOT NULL,
    age_groups TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
    is_free BOOLEAN,
    pricing_status TEXT NOT NULL
      CHECK (pricing_status IN ('free', 'paid', 'unknown')),
    price_text TEXT,
    url TEXT,
    organizer_name TEXT,
    organizer_url TEXT,
    language TEXT NOT NULL DEFAULT 'fi',
    tags TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
    content_category TEXT NOT NULL DEFAULT 'perhe-ja-harrastus'
      CHECK (content_category IN ('perhe-ja-harrastus', 'tuki-ja-mielenterveys')),
    classification_tags TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
    classification_method TEXT NOT NULL DEFAULT 'deterministic'
      CHECK (classification_method IN ('deterministic', 'genai', 'deterministic-fallback')),
    classification_reason TEXT,
    classification_hash TEXT,
    last_seen_run_id BIGINT REFERENCES ag_sync_runs (id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_ag_events_source_source_id UNIQUE (source, source_id)
  )`,
  `ALTER TABLE ag_sync_runs
    DROP CONSTRAINT IF EXISTS ag_sync_runs_source_check`,
  `ALTER TABLE ag_sync_runs
    ADD CONSTRAINT ag_sync_runs_source_check
    CHECK (source IN ('linked-events', 'lahella', 'kauniainen-web', 'seurakunnat', 'karo-eventpulse'))`,
  `ALTER TABLE ag_events
    DROP CONSTRAINT IF EXISTS ag_events_source_check`,
  `ALTER TABLE ag_events
    ADD CONSTRAINT ag_events_source_check
    CHECK (source IN ('linked-events', 'lahella', 'kauniainen-web', 'seurakunnat', 'karo-eventpulse'))`,
  `ALTER TABLE ag_events
    ADD COLUMN IF NOT EXISTS content_category TEXT NOT NULL DEFAULT 'perhe-ja-harrastus'`,
  `ALTER TABLE ag_events
    ADD COLUMN IF NOT EXISTS classification_tags TEXT[] NOT NULL DEFAULT '{}'::TEXT[]`,
  `ALTER TABLE ag_events
    ADD COLUMN IF NOT EXISTS classification_method TEXT NOT NULL DEFAULT 'deterministic'`,
  `ALTER TABLE ag_events
    ADD COLUMN IF NOT EXISTS classification_reason TEXT`,
  `ALTER TABLE ag_events
    ADD COLUMN IF NOT EXISTS classification_hash TEXT`,
  `ALTER TABLE ag_events
    ADD COLUMN IF NOT EXISTS duplicate_of_id TEXT`,
  `ALTER TABLE ag_events
    ADD COLUMN IF NOT EXISTS dedup_group_key TEXT`,
  `ALTER TABLE ag_events
    ADD COLUMN IF NOT EXISTS dedup_method TEXT`,
  `ALTER TABLE ag_events
    ADD COLUMN IF NOT EXISTS dedup_confidence DOUBLE PRECISION`,
  `ALTER TABLE ag_events
    ADD COLUMN IF NOT EXISTS dedup_reason TEXT`,
  `ALTER TABLE ag_events
    ADD COLUMN IF NOT EXISTS registration_status TEXT NOT NULL DEFAULT 'unknown'`,
  `CREATE INDEX IF NOT EXISTS idx_ag_events_duplicate_of_id
    ON ag_events (duplicate_of_id)
    WHERE duplicate_of_id IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS idx_ag_events_active_start_time
    ON ag_events (start_time)
    WHERE is_active = TRUE`,
  `CREATE INDEX IF NOT EXISTS idx_ag_events_venue_id
    ON ag_events (venue_id)`,
  `CREATE INDEX IF NOT EXISTS idx_ag_events_tags_gin
    ON ag_events USING GIN (tags)`,
  `CREATE INDEX IF NOT EXISTS idx_ag_events_age_groups_gin
    ON ag_events USING GIN (age_groups)`,
  `CREATE INDEX IF NOT EXISTS idx_ag_events_effective_end
    ON ag_events (COALESCE(recurrence_end, end_time, start_time))
    WHERE is_active = TRUE`,
  `CREATE INDEX IF NOT EXISTS idx_ag_events_finnish_fts_gin
    ON ag_events USING GIN (
      to_tsvector('finnish', COALESCE(title, '') || ' ' || COALESCE(description, ''))
    )`,
  `CREATE INDEX IF NOT EXISTS idx_ag_events_content_category
    ON ag_events (content_category)
    WHERE is_active = TRUE`,
  `CREATE INDEX IF NOT EXISTS idx_ag_events_classification_hash
    ON ag_events (classification_hash)
    WHERE classification_hash IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS ag_feed_configs (
    source TEXT PRIMARY KEY
      CHECK (source IN ('linked-events', 'lahella', 'kauniainen-web', 'seurakunnat', 'karo-eventpulse')),
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    timeout_ms INTEGER NOT NULL DEFAULT 5000 CHECK (timeout_ms >= 500 AND timeout_ms <= 60000),
    page_size INTEGER NOT NULL DEFAULT 50 CHECK (page_size >= 5 AND page_size <= 100),
    max_pages INTEGER NOT NULL DEFAULT 5 CHECK (max_pages >= 1 AND max_pages <= 20),
    include_general_fallback BOOLEAN NOT NULL DEFAULT TRUE,
    physical_places_only BOOLEAN NOT NULL DEFAULT TRUE,
    genai_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    extra_exclude_keywords TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
    notes TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `ALTER TABLE ag_feed_configs
    DROP CONSTRAINT IF EXISTS ag_feed_configs_source_check`,
  `ALTER TABLE ag_feed_configs
    ADD CONSTRAINT ag_feed_configs_source_check
    CHECK (source IN ('linked-events', 'lahella', 'kauniainen-web', 'seurakunnat', 'karo-eventpulse'))`,
  `INSERT INTO ag_feed_configs (
    source, enabled, timeout_ms, page_size, max_pages,
    include_general_fallback, physical_places_only, genai_enabled, notes
  )
  VALUES
    ('linked-events', TRUE, 3860, 25, 1, TRUE, FALSE, FALSE, 'Helsinki, Espoo ja Vantaa Linked Events API'),
    ('lahella', TRUE, 4500, 100, 6, FALSE, TRUE, TRUE, 'Lähellä.fi PKS-kunnat (region=city/FI/...) + GenAI harmaan alueen luokittelu'),
    ('seurakunnat', TRUE, 10000, 100, 3, FALSE, TRUE, FALSE, 'Kirkontapahtumat.fi KML (Töölö, Espoo, Kauniainen) + Vantaan seurakunnat Lukkari REST'),
    ('karo-eventpulse', TRUE, 10000, 100, 1, FALSE, TRUE, FALSE, 'Karo EventPulse JSON-LD (Töölön seurakunta, yhtenäinen taksonomia)')
  ON CONFLICT (source) DO NOTHING`,
  `CREATE TABLE IF NOT EXISTS ag_support_users (
    id BIGSERIAL PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    display_name TEXT,
    role TEXT NOT NULL DEFAULT 'tuki'
      CHECK (role IN ('tuki', 'admin')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    added_by TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ag_support_users_active_email
    ON ag_support_users (LOWER(email))
    WHERE is_active = TRUE`,
] as const

const ensuredPools = new WeakMap<PgPoolLike, Promise<void>>()

/**
 * Idempotently ensures the `ag_venues`, `ag_sync_runs`, and `ag_events` tables,
 * classification columns, and indexes exist in PostgreSQL. Safe to call on cold starts;
 * memoized per pool.
 */
export async function ensureAgSchema(pool: PgPoolLike): Promise<void> {
  const existing = ensuredPools.get(pool)
  if (existing) return existing

  const promise = (async () => {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      for (const statement of AG_SCHEMA_STATEMENTS) {
        await client.query(statement)
      }
      await client.query('COMMIT')
    } catch (error) {
      try {
        await client.query('ROLLBACK')
      } catch {
        // Ignore rollback failure when propagating original DDL error.
      }
      ensuredPools.delete(pool)
      throw error
    } finally {
      client.release()
    }
  })()

  ensuredPools.set(pool, promise)
  return promise
}
