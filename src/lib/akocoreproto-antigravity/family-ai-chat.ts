import 'server-only'

import { GoogleGenAI } from '@google/genai'
import {
  DEFAULT_GEMINI_CLASSIFIER_MODEL,
  FALLBACK_GEMINI_CLASSIFIER_MODEL,
} from './classifier-genai'
import { getSharedPostgresPool } from './db/pool'

export const FAMILY_AI_DAILY_LIMIT = 10
export const FAMILY_AI_WINDOW_HOURS = 24

export interface FamilyAiQuotaStatus {
  limit: number
  used: number
  remaining: number
  resetAt: string | null
  windowHours: number
}

export interface FamilyAiHistoryMessage {
  role: 'user' | 'model'
  text: string
}

export interface FamilyAiNearbyEventSnippet {
  title: string
  venue?: string
  city?: string
  time?: string
  ageGroup?: string
  price?: string
  distanceKm?: number
}

export interface FamilyAiReplyResult {
  answer: string
  model: string
  quota: FamilyAiQuotaStatus
}

declare global {
  var __agAiChatTableReady: boolean | undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isModelNotFound(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err)
  return /NOT_FOUND|404/.test(raw) && /model/i.test(raw)
}

export function isGeminiApiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim())
}

export function resolveFamilyAiModel(): string {
  return (
    process.env.GEMINI_CHAT_MODEL?.trim() ||
    process.env.GEMINI_CLASSIFIER_MODEL?.trim() ||
    DEFAULT_GEMINI_CLASSIFIER_MODEL
  )
}

async function ensureAiChatUsageTable(): Promise<void> {
  if (globalThis.__agAiChatTableReady) return
  const pool = await getSharedPostgresPool()
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ag_ai_chat_usage (
      id BIGSERIAL PRIMARY KEY,
      user_id TEXT NOT NULL,
      model TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `)
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_ag_ai_chat_usage_user_created
      ON ag_ai_chat_usage (user_id, created_at DESC);
  `)
  globalThis.__agAiChatTableReady = true
}

export async function getFamilyAiQuota(userId: string): Promise<FamilyAiQuotaStatus> {
  await ensureAiChatUsageTable()
  const pool = await getSharedPostgresPool()
  const result = await pool.query<{ used_count: string; oldest_at: Date | string | null }>(
    `
      SELECT
        COUNT(*)::text AS used_count,
        MIN(created_at) AS oldest_at
      FROM ag_ai_chat_usage
      WHERE user_id = $1
        AND created_at > NOW() - INTERVAL '24 hours'
    `,
    [userId],
  )

  const row = result.rows[0]
  const used = Math.max(0, Number.parseInt(row?.used_count ?? '0', 10) || 0)
  const remaining = Math.max(0, FAMILY_AI_DAILY_LIMIT - used)
  let resetAt: string | null = null
  if (used >= FAMILY_AI_DAILY_LIMIT && row?.oldest_at) {
    const oldestDate = new Date(row.oldest_at)
    if (!Number.isNaN(oldestDate.getTime())) {
      resetAt = new Date(oldestDate.getTime() + FAMILY_AI_WINDOW_HOURS * 3600 * 1000).toISOString()
    }
  }

  return {
    limit: FAMILY_AI_DAILY_LIMIT,
    used,
    remaining,
    resetAt,
    windowHours: FAMILY_AI_WINDOW_HOURS,
  }
}

async function recordFamilyAiUsage(userId: string, model: string): Promise<void> {
  await ensureAiChatUsageTable()
  const pool = await getSharedPostgresPool()
  await pool.query(
    `INSERT INTO ag_ai_chat_usage (user_id, model) VALUES ($1, $2)`,
    [userId, model],
  )
}

function summarizeProfileForAi(rawProfile: unknown): string {
  if (!isRecord(rawProfile)) {
    return 'Käyttäjän perheprofiilia ei ole vielä täydennetty.'
  }

  const lines: string[] = []
  if (typeof rawProfile.familyName === 'string' && rawProfile.familyName.trim()) {
    lines.push(`Perhe: ${rawProfile.familyName.trim()}`)
  }
  const homeCity = typeof rawProfile.homeCity === 'string' ? rawProfile.homeCity.trim() : ''
  const area = typeof rawProfile.area === 'string' ? rawProfile.area.trim() : ''
  if (area || homeCity) {
    lines.push(`Kotialue (karkea): ${area || homeCity}`)
  }

  if (Array.isArray(rawProfile.children) && rawProfile.children.length > 0) {
    const kids = rawProfile.children
      .filter(isRecord)
      .map((c) => {
        const age = typeof c.ageLabel === 'string' ? c.ageLabel.trim() : ''
        const group =
          typeof c.group === 'string'
            ? c.group.trim()
            : typeof c.ageGroup === 'string'
              ? c.ageGroup.trim()
              : ''
        return age && group ? `${age} (${group})` : age || group
      })
      .filter(Boolean)
    if (kids.length > 0) {
      lines.push(`Lapset: ${kids.join(', ')}`)
    }
  } else if (typeof rawProfile.childrenSummary === 'string' && rawProfile.childrenSummary.trim()) {
    lines.push(`Lapset: ${rawProfile.childrenSummary.trim()}`)
  }

  if (Array.isArray(rawProfile.closeRelatives) && rawProfile.closeRelatives.length > 0) {
    const roles = rawProfile.closeRelatives
      .filter(isRecord)
      .map((r) => (typeof r.relationLabel === 'string' ? r.relationLabel.trim() : ''))
      .filter(Boolean)
    if (roles.length > 0) {
      lines.push(`Läheiset tukiverkostossa: ${roles.join(', ')}`)
    }
  }

  const interests = new Set<string>()
  if (isRecord(rawProfile.defaultPreset) && Array.isArray(rawProfile.defaultPreset.favoriteActivities)) {
    for (const item of rawProfile.defaultPreset.favoriteActivities) {
      if (typeof item === 'string' && item.trim()) interests.add(item.trim())
    }
  }
  if (Array.isArray(rawProfile.interests)) {
    for (const item of rawProfile.interests) {
      if (typeof item === 'string' && item.trim()) interests.add(item.trim())
    }
  }
  if (interests.size > 0) {
    lines.push(`Mieliaktiviteetit ja kiinnostukset: ${[...interests].join(', ')}`)
  }

  if (isRecord(rawProfile.filters)) {
    const filterParts: string[] = []
    if (typeof rawProfile.filters.targetCity === 'string' && rawProfile.filters.targetCity.trim()) {
      filterParts.push(`kaupunkirajaus: ${rawProfile.filters.targetCity.trim()}`)
    }
    if (typeof rawProfile.filters.maxDistanceKm === 'number') {
      filterParts.push(`hakusäde: ${rawProfile.filters.maxDistanceKm} km`)
    }
    if (
      Array.isArray(rawProfile.filters.targetAgeGroups) &&
      rawProfile.filters.targetAgeGroups.length > 0
    ) {
      const ageGroups = rawProfile.filters.targetAgeGroups.filter(
        (g): g is string => typeof g === 'string' && g.trim().length > 0,
      )
      if (ageGroups.length > 0) filterParts.push(`ikäryhmätoiveet: ${ageGroups.join(', ')}`)
    }
    if (filterParts.length > 0) {
      lines.push(`Hakuasetukset: ${filterParts.join(' • ')}`)
    }
  }

  if (isRecord(rawProfile.defaultPreset)) {
    const presetParts: string[] = []
    if (rawProfile.defaultPreset.onlyFreeEvents === true) {
      presetParts.push('suosii maksuttomia tapahtumia')
    }
    if (rawProfile.defaultPreset.weekendOrEveningFocus === true) {
      presetParts.push('painottaa viikonloppu- ja ilta-aikoja')
    }
    if (presetParts.length > 0) {
      lines.push(`Tapahtumatoiveet: ${presetParts.join(', ')}`)
    }
  }

  return lines.length > 0 ? lines.join('\n') : 'Perheprofiilin perustiedot ovat vielä tyhjät.'
}

function buildSystemInstruction(
  rawProfile: unknown,
  nearbyEvents: FamilyAiNearbyEventSnippet[],
): string {
  const profileSummary = summarizeProfileForAi(rawProfile)
  const eventsSection =
    nearbyEvents.length > 0
      ? `\n\nAJANKOHTAISIA LÄHIALUEEN TAPAHTUMIA (käyttäjän nykyisestä syötteestä):\n${nearbyEvents
          .slice(0, 12)
          .map((evt, idx) => {
            const parts = [
              evt.title,
              evt.venue || evt.city,
              evt.time,
              evt.ageGroup,
              evt.price,
              typeof evt.distanceKm === 'number' ? `${evt.distanceKm} km` : '',
            ].filter(Boolean)
            return `${idx + 1}. ${parts.join(' | ')}`
          })
          .join('\n')}`
      : ''

  return `Olet Perhepiiri AI, ystävällinen ja käytännöllinen suomenkielinen avustaja pääkaupunkiseudun (Helsinki, Espoo, Vantaa, Kauniainen) lapsiperheille.

TEHTÄVÄSI:
- Auta perhettä keksimään tekemistä, tapahtumia, puistoja, retkiä, arjen vinkkejä ja keskustelunavauksia toisten perheiden kanssa.
- Ota vastauksissasi automaattisesti huomioon alla oleva käyttäjän profiili (kotialue, lasten iät, mieliaktiviteetit, maksuttomuus- ja aikatoiveet).
- Jos käyttäjä kysyy menovinkkejä ja alla on sopivia ajankohtaisia tapahtumia, suosittele ensisijaisesti niitä selkeästi.
- Vastaa tiiviisti, selkeästi ja kannustavasti suomeksi (ellei käyttäjä kirjoita muulla kielellä).
- Älä keksi olemattomia kellonaikoja tai osoitteita; sano rehellisesti, jos et ole varma tarkasta aukioloajasta.
- Älä pyydä tai toista arkaluonteisia henkilötietoja (kotiosoite, henkilötunnus, terveystiedot).

KÄYTTÄJÄN PROFIILIKONTEKSTI (vain karkea alue & asetukset, ei tarkkaa kotiosoitetta):
${profileSummary}${eventsSection}`
}

export async function runFamilyAiChat(params: {
  userId: string
  rawFamilyProfile: unknown
  message: string
  history: FamilyAiHistoryMessage[]
  nearbyEvents: FamilyAiNearbyEventSnippet[]
}): Promise<FamilyAiReplyResult> {
  const quotaBefore = await getFamilyAiQuota(params.userId)
  if (quotaBefore.remaining <= 0) {
    const err = new Error(
      `Päiväkiintiösi (${FAMILY_AI_DAILY_LIMIT} kysymystä / 24 h) on täynnä.`,
    ) as Error & { statusCode?: number; quota?: FamilyAiQuotaStatus }
    err.statusCode = 429
    err.quota = quotaBefore
    throw err
  }

  const apiKey =
    process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim() || ''
  if (!apiKey) {
    const err = new Error(
      'Gemini API -avain (GEMINI_API_KEY) ei ole käytössä tässä ympäristössä.',
    ) as Error & { statusCode?: number; quota?: FamilyAiQuotaStatus }
    err.statusCode = 503
    err.quota = quotaBefore
    throw err
  }

  const systemInstruction = buildSystemInstruction(params.rawFamilyProfile, params.nearbyEvents)
  const sanitizedHistory = params.history
    .slice(-8)
    .filter((item) => item.text.trim().length > 0)
    .map((item) => ({
      role: item.role,
      parts: [{ text: item.text.trim().slice(0, 1500) }],
    }))

  const contents = [
    ...sanitizedHistory,
    { role: 'user' as const, parts: [{ text: params.message.trim().slice(0, 1500) }] },
  ]

  const client = new GoogleGenAI({ apiKey })
  let activeModel = resolveFamilyAiModel()

  const callGemini = async (model: string) => {
    const response = await client.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        temperature: 0.6,
        maxOutputTokens: 700,
      },
    })
    const text = response.text?.trim() ?? ''
    if (!text) throw new Error('Gemini palautti tyhjän vastauksen.')
    return text
  }

  let answer: string
  try {
    answer = await callGemini(activeModel)
  } catch (firstErr) {
    if (isModelNotFound(firstErr) && activeModel !== FALLBACK_GEMINI_CLASSIFIER_MODEL) {
      activeModel = FALLBACK_GEMINI_CLASSIFIER_MODEL
      answer = await callGemini(activeModel)
    } else {
      throw firstErr
    }
  }

  await recordFamilyAiUsage(params.userId, activeModel)
  const quotaAfter = await getFamilyAiQuota(params.userId)

  return {
    answer,
    model: activeModel,
    quota: quotaAfter,
  }
}
