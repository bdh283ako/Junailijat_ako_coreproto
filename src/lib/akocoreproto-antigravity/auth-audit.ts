import 'server-only'

import { getSharedPostgresPool } from './db/pool'
import type { PgPoolLike } from './db/schema'

export interface AuthAuditRecord {
  id: number
  userId: string | null
  email: string | null
  provider: string
  status: 'success' | 'error'
  errorMessage: string | null
  createdAt: string
}

declare global {
  var __agAuthEventsTableReady: boolean | undefined
}

export async function ensureAuthEventsTable(poolOverride?: PgPoolLike): Promise<PgPoolLike> {
  const pool = poolOverride ?? (await getSharedPostgresPool())
  if (globalThis.__agAuthEventsTableReady) return pool
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ag_auth_events (
      id BIGSERIAL PRIMARY KEY,
      user_id TEXT,
      email TEXT,
      provider TEXT NOT NULL DEFAULT 'google',
      status TEXT NOT NULL,
      error_message TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `)
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_ag_auth_events_email_created
      ON ag_auth_events (email, created_at DESC);
  `)
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_ag_auth_events_status_created
      ON ag_auth_events (status, created_at DESC);
  `)
  globalThis.__agAuthEventsTableReady = true
  return pool
}

/**
 * Fail-safe audit logger for Google OAuth sign-in attempts (success / error).
 * Never throws so authentication flow is never disrupted by telemetry errors.
 */
export async function recordAuthAuditEvent(entry: {
  userId?: string | number | null
  email?: string | null
  provider?: string
  status: 'success' | 'error'
  errorMessage?: string | null
}): Promise<void> {
  try {
    const pool = await ensureAuthEventsTable()
    const normalizedEmail = entry.email ? entry.email.trim().toLowerCase() : null
    const userId =
      entry.userId !== undefined && entry.userId !== null ? String(entry.userId) : null
    const errorMessage = entry.errorMessage ? entry.errorMessage.slice(0, 500) : null
    await pool.query(
      `
        INSERT INTO ag_auth_events (user_id, email, provider, status, error_message)
        VALUES ($1, $2, $3, $4, $5)
      `,
      [userId, normalizedEmail, entry.provider || 'google', entry.status, errorMessage],
    )
  } catch (err) {
    console.warn('[auth-audit] Failed to record auth event:', err)
  }
}

export async function listRecentAuthErrors(
  limit = 20,
  poolOverride?: PgPoolLike,
): Promise<AuthAuditRecord[]> {
  const pool = await ensureAuthEventsTable(poolOverride)
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)))
  const res = await pool.query<{
    id: string
    user_id: string | null
    email: string | null
    provider: string
    status: 'success' | 'error'
    error_message: string | null
    created_at: Date | string
  }>(
    `
      SELECT id::text, user_id, email, provider, status, error_message, created_at
      FROM ag_auth_events
      WHERE status = 'error'
      ORDER BY created_at DESC, id DESC
      LIMIT $1
    `,
    [safeLimit],
  )
  return res.rows.map((r) => ({
    id: Number(r.id),
    userId: r.user_id,
    email: r.email,
    provider: r.provider,
    status: r.status,
    errorMessage: r.error_message,
    createdAt:
      r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
  }))
}
