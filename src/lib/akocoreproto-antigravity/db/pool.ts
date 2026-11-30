import 'server-only'

import config from '@payload-config'
import { getPayload } from 'payload'
import type { PgPoolLike } from './schema'

declare global {
  var __agPostgresPoolPromise: Promise<PgPoolLike> | undefined
}

/**
 * Resolves the configured PostgreSQL connection URL lazily at runtime
 * (`DATABASE_URL` with `POSTGRES_URL` fallback for Vercel/Neon integrations).
 */
export function resolvePostgresConnectionUrl(): string | null {
  const url =
    process.env.DATABASE_URL?.trim() || process.env.POSTGRES_URL?.trim() || ''
  return url || null
}

/**
 * Returns the shared PostgreSQL connection pool managed by Payload CMS
 * (`src/payload.config.ts`: `max: process.env.VERCEL ? 5 : 10`, `idleTimeoutMillis: 10_000`,
 * `sslmode=verify-full` for Neon/remote hosts and `sslmode=disable` for localhost).
 *
 * Cached on `globalThis` so concurrent serverless/HMR calls share one pool promise
 * without opening competing `pg.Pool` instances. Never called at module import time.
 */
export async function getSharedPostgresPool(
  override?: PgPoolLike,
): Promise<PgPoolLike> {
  if (override) return override

  if (!resolvePostgresConnectionUrl()) {
    throw new Error(
      'DATABASE_URL or POSTGRES_URL must be set to connect to PostgreSQL.',
    )
  }

  if (!globalThis.__agPostgresPoolPromise) {
    globalThis.__agPostgresPoolPromise = (async () => {
      const payload = await getPayload({ config })
      const dbWithPool = payload.db as unknown as { pool?: PgPoolLike }
      if (!dbWithPool.pool || typeof dbWithPool.pool.query !== 'function') {
        throw new Error(
          'PostgreSQL connection pool is not available on Payload database adapter.',
        )
      }
      return dbWithPool.pool
    })().catch((err) => {
      globalThis.__agPostgresPoolPromise = undefined
      throw err
    })
  }

  return globalThis.__agPostgresPoolPromise
}
