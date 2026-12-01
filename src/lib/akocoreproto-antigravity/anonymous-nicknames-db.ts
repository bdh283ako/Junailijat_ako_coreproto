import 'server-only'

import { createHash } from 'node:crypto'
import { getSharedPostgresPool } from './db/pool'

let ensureNicknamesSchemaPromise: Promise<void> | null = null

export function normalizeAnonymousNicknameKey(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

export async function ensureAnonymousNicknamesSchema(): Promise<void> {
  if (!ensureNicknamesSchemaPromise) {
    ensureNicknamesSchemaPromise = (async () => {
      const pool = await getSharedPostgresPool()
      await pool.query(`
        CREATE TABLE IF NOT EXISTS ag_anonymous_nicknames (
          user_id TEXT PRIMARY KEY,
          nickname TEXT NOT NULL,
          nickname_normalized TEXT NOT NULL UNIQUE,
          has_chatted BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `)
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_ag_anonymous_nicknames_chatted
          ON ag_anonymous_nicknames (has_chatted, updated_at DESC);
      `)
    })().catch((err) => {
      ensureNicknamesSchemaPromise = null
      throw err
    })
  }
  await ensureNicknamesSchemaPromise
}

export interface AnonymousNicknameRecord {
  userId: string
  nickname: string
  nicknameNormalized: string
  hasChatted: boolean
}

export async function getUserAnonymousNickname(
  userId: string,
): Promise<AnonymousNicknameRecord | null> {
  await ensureAnonymousNicknamesSchema()
  const pool = await getSharedPostgresPool()
  const res = await pool.query<{
    user_id: string
    nickname: string
    nickname_normalized: string
    has_chatted: boolean
  }>(
    `SELECT user_id, nickname, nickname_normalized, has_chatted
     FROM ag_anonymous_nicknames
     WHERE user_id = $1
     LIMIT 1`,
    [userId],
  )
  const row = res.rows[0]
  if (!row) return null
  return {
    userId: row.user_id,
    nickname: row.nickname,
    nicknameNormalized: row.nickname_normalized,
    hasChatted: Boolean(row.has_chatted),
  }
}

/**
 * Returns all normalized nicknames currently reserved or previously used in anonymous chats
 * by any other user (including tombstoned deleted users who chatted anonymously).
 */
export async function listTakenAnonymousNicknames(
  excludeUserId?: string,
): Promise<{ normalizedSet: Set<string>; displaySamples: string[] }> {
  await ensureAnonymousNicknamesSchema()
  const pool = await getSharedPostgresPool()
  const res = await pool.query<{ nickname: string; nickname_normalized: string }>(
    excludeUserId
      ? `SELECT nickname, nickname_normalized
         FROM ag_anonymous_nicknames
         WHERE user_id <> $1
         ORDER BY updated_at DESC
         LIMIT 500`
      : `SELECT nickname, nickname_normalized
         FROM ag_anonymous_nicknames
         ORDER BY updated_at DESC
         LIMIT 500`,
    excludeUserId ? [excludeUserId] : [],
  )

  const normalizedSet = new Set<string>()
  const displaySamples: string[] = []
  for (const row of res.rows) {
    if (row.nickname_normalized) {
      normalizedSet.add(row.nickname_normalized)
    }
    if (row.nickname && displaySamples.length < 25) {
      displaySamples.push(row.nickname)
    }
  }
  return { normalizedSet, displaySamples }
}

export type ClaimNicknameResult =
  | { ok: true; nickname: string; hasChatted: boolean }
  | { ok: false; conflict: boolean; error: string }

/**
 * Atomically claims or updates the signed-in user's shared anonymous alias (used in both
 * Hoodit community board and Tralalero Taapero AI chat). Enforces global uniqueness
 * against every other user who has reserved or chatted under an anonymous nickname.
 */
export async function claimAnonymousNickname(
  userId: string,
  rawNickname: string,
  options: { markChatted?: boolean } = {},
): Promise<ClaimNicknameResult> {
  const cleaned = rawNickname
    .replace(/["'`\r\n]/g, ' ')
    .replace(/[^a-zA-ZåäöÅÄÖ0-9 _-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 28)

  if (cleaned.length < 3) {
    return {
      ok: false,
      conflict: false,
      error: 'Nimimerkin tulee olla vähintään 3 merkkiä pitkä.',
    }
  }

  const normalized = normalizeAnonymousNicknameKey(cleaned)
  const markChatted = Boolean(options.markChatted)

  await ensureAnonymousNicknamesSchema()
  const pool = await getSharedPostgresPool()

  // Fast pre-check against other owners
  const conflictCheck = await pool.query<{ user_id: string }>(
    `SELECT user_id
     FROM ag_anonymous_nicknames
     WHERE nickname_normalized = $1
       AND user_id <> $2
     LIMIT 1`,
    [normalized, userId],
  )
  if (conflictCheck.rows.length > 0) {
    return {
      ok: false,
      conflict: true,
      error: `Nimimerkki "${cleaned}" on jo toisen keskustelijan käytössä. Valitse toinen tai arvo uusi.`,
    }
  }

  try {
    const res = await pool.query<{ nickname: string; has_chatted: boolean }>(
      `INSERT INTO ag_anonymous_nicknames (user_id, nickname, nickname_normalized, has_chatted, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (user_id) DO UPDATE
       SET nickname = EXCLUDED.nickname,
           nickname_normalized = EXCLUDED.nickname_normalized,
           has_chatted = ag_anonymous_nicknames.has_chatted OR EXCLUDED.has_chatted,
           updated_at = NOW()
       RETURNING nickname, has_chatted`,
      [userId, cleaned, normalized, markChatted],
    )
    const saved = res.rows[0]
    return {
      ok: true,
      nickname: saved?.nickname ?? cleaned,
      hasChatted: Boolean(saved?.has_chatted),
    }
  } catch (err) {
    const pgCode =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : ''
    if (pgCode === '23505') {
      return {
        ok: false,
        conflict: true,
        error: `Nimimerkki "${cleaned}" on jo toisen keskustelijan käytössä. Valitse toinen tai arvo uusi.`,
      }
    }
    throw err
  }
}

/**
 * GDPR-safe account deletion cleanup:
 * - If the user has chatted anonymously, tombstones the row (`deleted:<hash>`) without PII
 *   so no future user can impersonate their past anonymous nickname.
 * - Otherwise deletes the unused reservation outright.
 */
export async function releaseOrTombstoneAnonymousNickname(userId: string): Promise<void> {
  await ensureAnonymousNicknamesSchema()
  const pool = await getSharedPostgresPool()
  const existing = await getUserAnonymousNickname(userId)
  if (!existing) return
  if (existing.hasChatted) {
    const tombstoneId = `deleted:${createHash('sha256').update(`${userId}:${existing.nicknameNormalized}`).digest('hex').slice(0, 16)}`
    await pool.query(
      `UPDATE ag_anonymous_nicknames
       SET user_id = $1, updated_at = NOW()
       WHERE user_id = $2`,
      [tombstoneId, userId],
    )
  } else {
    await pool.query(`DELETE FROM ag_anonymous_nicknames WHERE user_id = $1`, [userId])
  }
}
