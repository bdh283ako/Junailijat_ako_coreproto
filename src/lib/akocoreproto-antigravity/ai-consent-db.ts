import 'server-only'

import { getSharedPostgresPool } from './db/pool'

export type AiConsentStatus = 'pending' | 'accepted' | 'declined'

export const CURRENT_AI_CONSENT_POLICY_VERSION = 'v1'

export interface UserAiConsentRecord {
  status: AiConsentStatus
  policyVersion: string
  updatedAt: string | null
}

declare global {
  var __agAiConsentsTableReady: boolean | undefined
}

async function ensureAiConsentsTable(): Promise<void> {
  if (globalThis.__agAiConsentsTableReady) return
  const pool = await getSharedPostgresPool()
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ag_ai_consents (
      user_id TEXT PRIMARY KEY,
      status TEXT NOT NULL CHECK (status IN ('accepted', 'declined')),
      policy_version TEXT NOT NULL DEFAULT 'v1',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `)
  globalThis.__agAiConsentsTableReady = true
}

export async function getUserAiConsent(userId: string): Promise<UserAiConsentRecord> {
  await ensureAiConsentsTable()
  const pool = await getSharedPostgresPool()
  const result = await pool.query<{
    status: 'accepted' | 'declined'
    policy_version: string
    updated_at: Date | string
  }>(
    `
      SELECT status, policy_version, updated_at
      FROM ag_ai_consents
      WHERE user_id = $1
      LIMIT 1
    `,
    [userId],
  )
  const row = result.rows[0]
  if (!row) {
    return {
      status: 'pending',
      policyVersion: CURRENT_AI_CONSENT_POLICY_VERSION,
      updatedAt: null,
    }
  }
  return {
    status: row.status === 'accepted' ? 'accepted' : 'declined',
    policyVersion: row.policy_version || CURRENT_AI_CONSENT_POLICY_VERSION,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  }
}

export async function setUserAiConsent(
  userId: string,
  status: 'accepted' | 'declined',
): Promise<UserAiConsentRecord> {
  await ensureAiConsentsTable()
  const pool = await getSharedPostgresPool()
  const result = await pool.query<{
    status: 'accepted' | 'declined'
    policy_version: string
    updated_at: Date | string
  }>(
    `
      INSERT INTO ag_ai_consents (user_id, status, policy_version, updated_at)
      VALUES ($1, $2, $3, NOW())
      ON CONFLICT (user_id)
      DO UPDATE SET
        status = EXCLUDED.status,
        policy_version = EXCLUDED.policy_version,
        updated_at = NOW()
      RETURNING status, policy_version, updated_at
    `,
    [userId, status, CURRENT_AI_CONSENT_POLICY_VERSION],
  )
  const row = result.rows[0]
  return {
    status: row?.status === 'accepted' ? 'accepted' : 'declined',
    policyVersion: row?.policy_version || CURRENT_AI_CONSENT_POLICY_VERSION,
    updatedAt: row?.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  }
}

export async function resetUserAiConsent(userId: string): Promise<void> {
  await ensureAiConsentsTable()
  const pool = await getSharedPostgresPool()
  await pool.query(`DELETE FROM ag_ai_consents WHERE user_id = $1`, [userId])
}
