import 'server-only'

import { GoogleGenAI, Type } from '@google/genai'
import {
  DEFAULT_GEMINI_CLASSIFIER_MODEL,
  FALLBACK_GEMINI_CLASSIFIER_MODEL,
} from './classifier-genai'
import { getSharedPostgresPool } from './db/pool'
import { ensureAgSchema, type PgPoolLike } from './db/schema'
import type { FeedSourceId, GeoConfidence } from './types'

export type DedupMethod = 'deterministic' | 'genai'

export interface DedupEventItem {
  id: string
  source: FeedSourceId
  sourceId: string
  title: string
  startTime: string
  venueName: string
  streetAddress: string | null
  municipality: string | null
  geoConfidence: GeoConfidence
  url: string | null
  duplicateOfId: string | null
  dedupGroupKey: string | null
  dedupMethod: DedupMethod | null
  dedupConfidence: number | null
  dedupReason: string | null
}

export interface DuplicateGroupRecord {
  groupKey: string
  canonical: DedupEventItem
  duplicates: DedupEventItem[]
}

export interface DuplicateListResult {
  totalDuplicateEvents: number
  totalGroups: number
  byMethod: {
    deterministic: number
    genai: number
  }
  geminiConfigured: boolean
  groups: DuplicateGroupRecord[]
}

export interface RunDeduplicationResult {
  scannedEvents: number
  groupsFound: number
  duplicatesMarked: number
  deterministicMarked: number
  genaiMarked: number
  genaiCandidatesChecked: number
  genaiModel: string | null
  genaiSkippedReason: string | null
}

interface ActiveEventDedupRow {
  id: string
  source: FeedSourceId
  source_id: string
  title: string
  description: string | null
  start_time: Date | string
  url: string | null
  venue_key: string
  venue_name: string
  venue_street_address: string | null
  venue_municipality: string | null
  venue_geo_confidence: GeoConfidence
  duplicate_of_id: string | null
  dedup_group_key: string | null
  dedup_method: DedupMethod | null
  dedup_confidence: number | null
  dedup_reason: string | null
}

const GEO_RANK: Record<GeoConfidence, number> = {
  exact: 3,
  'municipality-fallback': 2,
  unverified: 1,
}

const SOURCE_RANK: Record<FeedSourceId, number> = {
  'linked-events': 3,
  'karo-eventpulse': 3,
  seurakunnat: 2,
  'kauniainen-web': 2,
  lahella: 1,
}

const MAX_GEMINI_PAIRS = 10

function isModelNotFound(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err)
  return /NOT_FOUND|404/.test(raw) && /model/i.test(raw)
}

export function normalizeTitleForDedup(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[–—\-:/|•·.,!?()[\]"'’”«»]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function titleTokens(normalizedTitle: string): Set<string> {
  return new Set(
    normalizedTitle
      .split(' ')
      .map((t) => t.trim())
      .filter((t) => t.length >= 2),
  )
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let intersection = 0
  for (const token of a) {
    if (b.has(token)) intersection += 1
  }
  const union = a.size + b.size - intersection
  return union > 0 ? intersection / union : 0
}

function toEpochMinutes(value: Date | string): number {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return 0
  return Math.round(date.getTime() / 60_000)
}

function toIsoString(value: Date | string): string {
  if (value instanceof Date) return value.toISOString()
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString()
}

function scoreCanonicalPriority(row: ActiveEventDedupRow): number {
  const geo = (GEO_RANK[row.venue_geo_confidence] ?? 1) * 100
  const src = (SOURCE_RANK[row.source] ?? 1) * 10
  const meta =
    (row.description && row.description.trim().length > 20 ? 3 : 0) +
    (row.venue_street_address ? 2 : 0) +
    (row.url ? 1 : 0)
  return geo + src + meta
}

function mapRowToItem(row: ActiveEventDedupRow): DedupEventItem {
  return {
    id: row.id,
    source: row.source,
    sourceId: row.source_id,
    title: row.title,
    startTime: toIsoString(row.start_time),
    venueName: row.venue_name,
    streetAddress: row.venue_street_address,
    municipality: row.venue_municipality,
    geoConfidence: row.venue_geo_confidence,
    url: row.url,
    duplicateOfId: row.duplicate_of_id,
    dedupGroupKey: row.dedup_group_key,
    dedupMethod: row.dedup_method,
    dedupConfidence: row.dedup_confidence,
    dedupReason: row.dedup_reason,
  }
}

interface GrayPairCandidate {
  pairId: string
  canonical: ActiveEventDedupRow
  candidate: ActiveEventDedupRow
  similarity: number
  timeDiffMin: number
}

async function verifyGrayPairsWithGemini(
  pairs: GrayPairCandidate[],
): Promise<{
  matches: Map<string, { confidence: number; reason: string }>
  model: string | null
  skippedReason: string | null
}> {
  const matches = new Map<string, { confidence: number; reason: string }>()
  if (pairs.length === 0) {
    return { matches, model: null, skippedReason: null }
  }

  const apiKey =
    process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim() || ''
  if (!apiKey) {
    return {
      matches,
      model: null,
      skippedReason: 'GEMINI_API_KEY ei ole asetettu',
    }
  }

  const preferredModel =
    process.env.GEMINI_CLASSIFIER_MODEL?.trim() || DEFAULT_GEMINI_CLASSIFIER_MODEL
  const client = new GoogleGenAI({ apiKey })

  const payload = pairs.slice(0, MAX_GEMINI_PAIRS).map((p) => ({
    pairId: p.pairId,
    eventA: {
      source: p.canonical.source,
      title: p.canonical.title,
      startTime: toIsoString(p.canonical.start_time),
      venue: p.canonical.venue_name,
      address: p.canonical.venue_street_address,
      municipality: p.canonical.venue_municipality,
    },
    eventB: {
      source: p.candidate.source,
      title: p.candidate.title,
      startTime: toIsoString(p.candidate.start_time),
      venue: p.candidate.venue_name,
      address: p.candidate.venue_street_address,
      municipality: p.candidate.venue_municipality,
    },
  }))

  const prompt = `Arvioi kukin tapahtumapari: kuvaavatko eventA ja eventB TÄSMÄLLEEN SAMAA fyysistä tapahtumaa (sama tilaisuus, sama paikka, sama ajankohta), vaikka otsikko tai lähde eroaa hieman?
Vastaa tiukasti: jos kyse on eri tapahtumasta (esim. eri kerho, eri ikäryhmä tai selvästi eri paikka), isDuplicate = false.
Perustele lyhyesti suomeksi (reason).

Parit:
${JSON.stringify(payload, null, 2)}`

  const callModel = async (model: string) => {
    const response = await new Promise<Awaited<ReturnType<typeof client.models.generateContent>>>(
      (resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Gemini deduplication aikakatkaistiin (20 s)')), 20_000)
        client.models
          .generateContent({
            model,
            contents: prompt,
            config: {
              temperature: 0.1,
              maxOutputTokens: 2048,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    pairId: { type: Type.STRING },
                    isDuplicate: { type: Type.BOOLEAN },
                    confidence: { type: Type.NUMBER },
                    reason: { type: Type.STRING },
                  },
                  required: ['pairId', 'isDuplicate', 'confidence', 'reason'],
                },
              },
            },
          })
          .then(
            (res) => {
              clearTimeout(timer)
              resolve(res)
            },
            (err) => {
              clearTimeout(timer)
              reject(err)
            },
          )
      },
    )
    return response.text?.trim() ?? '[]'
  }

  let activeModel = preferredModel
  let rawJson = '[]'
  try {
    try {
      rawJson = await callModel(activeModel)
    } catch (firstErr) {
      if (isModelNotFound(firstErr) && activeModel !== FALLBACK_GEMINI_CLASSIFIER_MODEL) {
        activeModel = FALLBACK_GEMINI_CLASSIFIER_MODEL
        rawJson = await callModel(activeModel)
      } else {
        throw firstErr
      }
    }

    const parsedUnknown = JSON.parse(rawJson) as unknown
    const parsed = Array.isArray(parsedUnknown)
      ? (parsedUnknown as Array<{
          pairId?: string
          isDuplicate?: boolean
          confidence?: number
          reason?: string
        }>)
      : []
    for (const entry of parsed) {
      if (
        typeof entry.pairId === 'string' &&
        entry.isDuplicate === true &&
        typeof entry.confidence === 'number' &&
        entry.confidence >= 0.75
      ) {
        matches.set(entry.pairId, {
          confidence: Math.min(1, Math.max(0, entry.confidence)),
          reason: (entry.reason || 'Gemini tunnisti samaksi tapahtumaksi').slice(0, 240),
        })
      }
    }
    return { matches, model: activeModel, skippedReason: null }
  } catch (err) {
    return {
      matches,
      model: activeModel,
      skippedReason: err instanceof Error ? err.message : 'Gemini-tarkistus epäonnistui',
    }
  }
}

export async function runEventDeduplication(options: {
  pool?: PgPoolLike
  useGemini?: boolean
} = {}): Promise<RunDeduplicationResult> {
  const pool = await getSharedPostgresPool(options.pool)
  await ensureAgSchema(pool)

  const res = await pool.query<ActiveEventDedupRow>(`
    SELECT
      e.id,
      e.source,
      e.source_id,
      e.title,
      e.description,
      e.start_time,
      e.url,
      v.venue_key,
      v.name AS venue_name,
      v.street_address AS venue_street_address,
      v.municipality AS venue_municipality,
      v.geo_confidence AS venue_geo_confidence,
      e.duplicate_of_id,
      e.dedup_group_key,
      e.dedup_method,
      e.dedup_confidence,
      e.dedup_reason
    FROM ag_events e
    INNER JOIN ag_venues v ON v.id = e.venue_id
    WHERE e.is_active = TRUE
      AND COALESCE(e.recurrence_end, e.end_time, e.start_time) >= NOW()
    ORDER BY e.start_time ASC, e.id ASC
  `)

  const rows = res.rows
  // Järjestetään prioriteettijärjestykseen (parhain kanoninen ensin),
  // jotta deterministinen valinta suosii aina tarkinta geoa ja ensisijaista lähdettä.
  const prepared = rows
    .map((row) => {
      const titleNorm = normalizeTitleForDedup(row.title)
      return {
        row,
        titleNorm,
        tokens: titleTokens(titleNorm),
        startMin: toEpochMinutes(row.start_time),
        cityNorm: (row.venue_municipality ?? '').trim().toLowerCase(),
        priority: scoreCanonicalPriority(row),
      }
    })
    .sort((a, b) => b.priority - a.priority || a.row.id.localeCompare(b.row.id))

  const canonicals: typeof prepared = []
  const markedDuplicates = new Map<
    string,
    {
      canonicalId: string
      groupKey: string
      method: DedupMethod
      confidence: number
      reason: string
    }
  >()
  const grayCandidates: GrayPairCandidate[] = []

  for (const item of prepared) {
    let matchedDeterministic = false

    for (const canon of canonicals) {
      const timeDiff = Math.abs(item.startMin - canon.startMin)
      if (timeDiff > 30) continue

      const sameVenue = item.row.venue_key === canon.row.venue_key
      const sameCity = Boolean(item.cityNorm && canon.cityNorm && item.cityNorm === canon.cityNorm)
      if (!sameVenue && !sameCity) continue

      const exactTitle = item.titleNorm.length >= 4 && item.titleNorm === canon.titleNorm
      const sim = exactTitle ? 1 : jaccardSimilarity(item.tokens, canon.tokens)

      if (exactTitle && timeDiff <= 15) {
        const groupKey = `${canon.titleNorm.slice(0, 60)}|${canon.startMin}|${canon.cityNorm || canon.row.venue_key}`
        markedDuplicates.set(item.row.id, {
          canonicalId: canon.row.id,
          groupKey,
          method: 'deterministic',
          confidence: sameVenue ? 0.99 : 0.94,
          reason: sameVenue
            ? `Täsmälleen sama otsikko, aloitusaika (±${timeDiff} min) ja paikka (${canon.row.venue_name}).`
            : `Täsmälleen sama otsikko, aloitusaika (±${timeDiff} min) ja kunta (${canon.row.venue_municipality ?? 'PKS'}).`,
        })
        matchedDeterministic = true
        break
      }

      if (sameVenue && timeDiff <= 5 && sim >= 0.72) {
        const groupKey = `${canon.titleNorm.slice(0, 60)}|${canon.startMin}|${canon.row.venue_key}`
        markedDuplicates.set(item.row.id, {
          canonicalId: canon.row.id,
          groupKey,
          method: 'deterministic',
          confidence: Math.round(sim * 100) / 100,
          reason: `Sama paikka (${canon.row.venue_name}), aloitusaika (±${timeDiff} min) ja otsikon samankaltaisuus ${Math.round(sim * 100)} %.`,
        })
        matchedDeterministic = true
        break
      }

      if (
        options.useGemini &&
        sim >= 0.35 &&
        sim < 0.72 &&
        grayCandidates.length < MAX_GEMINI_PAIRS
      ) {
        grayCandidates.push({
          pairId: `${canon.row.id}__${item.row.id}`,
          canonical: canon.row,
          candidate: item.row,
          similarity: sim,
          timeDiffMin: timeDiff,
        })
      }
    }

    if (!matchedDeterministic) {
      canonicals.push(item)
    }
  }

  let genaiModel: string | null = null
  let genaiSkippedReason: string | null = null
  let genaiMarked = 0

  if (options.useGemini && grayCandidates.length > 0) {
    const geminiResult = await verifyGrayPairsWithGemini(grayCandidates)
    genaiModel = geminiResult.model
    genaiSkippedReason = geminiResult.skippedReason
    for (const pair of grayCandidates) {
      const verdict = geminiResult.matches.get(pair.pairId)
      if (!verdict) continue
      if (markedDuplicates.has(pair.candidate.id)) continue
      const canonNorm = normalizeTitleForDedup(pair.canonical.title)
      const groupKey = `${canonNorm.slice(0, 60)}|${toEpochMinutes(pair.canonical.start_time)}|${(pair.canonical.venue_municipality ?? pair.canonical.venue_key).toLowerCase()}`
      markedDuplicates.set(pair.candidate.id, {
        canonicalId: pair.canonical.id,
        groupKey,
        method: 'genai',
        confidence: verdict.confidence,
        reason: verdict.reason,
      })
      genaiMarked += 1
    }
  }

  // Tallennetaan merkinnät ag_events-tauluun (mitään rivejä ei poisteta!)
  await pool.query(`
    UPDATE ag_events
    SET duplicate_of_id = NULL,
        dedup_group_key = NULL,
        dedup_method = NULL,
        dedup_confidence = NULL,
        dedup_reason = NULL
    WHERE is_active = TRUE
      AND duplicate_of_id IS NOT NULL
  `)

  const groupKeys = new Set<string>()
  for (const [dupId, info] of markedDuplicates.entries()) {
    groupKeys.add(info.groupKey)
    await pool.query(
      `
        UPDATE ag_events
        SET duplicate_of_id = $2,
            dedup_group_key = $3,
            dedup_method = $4,
            dedup_confidence = $5,
            dedup_reason = $6
        WHERE id = $1
      `,
      [dupId, info.canonicalId, info.groupKey, info.method, info.confidence, info.reason],
    )
  }

  const deterministicMarked = markedDuplicates.size - genaiMarked

  return {
    scannedEvents: rows.length,
    groupsFound: groupKeys.size,
    duplicatesMarked: markedDuplicates.size,
    deterministicMarked,
    genaiMarked,
    genaiCandidatesChecked: options.useGemini ? grayCandidates.length : 0,
    genaiModel,
    genaiSkippedReason,
  }
}

export async function listDuplicateGroupsFromDb(
  poolOverride?: PgPoolLike,
): Promise<DuplicateListResult> {
  const pool = await getSharedPostgresPool(poolOverride)
  await ensureAgSchema(pool)

  const res = await pool.query<ActiveEventDedupRow>(`
    SELECT
      e.id,
      e.source,
      e.source_id,
      e.title,
      e.description,
      e.start_time,
      e.url,
      v.venue_key,
      v.name AS venue_name,
      v.street_address AS venue_street_address,
      v.municipality AS venue_municipality,
      v.geo_confidence AS venue_geo_confidence,
      e.duplicate_of_id,
      e.dedup_group_key,
      e.dedup_method,
      e.dedup_confidence,
      e.dedup_reason
    FROM ag_events e
    INNER JOIN ag_venues v ON v.id = e.venue_id
    WHERE e.is_active = TRUE
      AND (
        e.duplicate_of_id IS NOT NULL
        OR e.id IN (
          SELECT DISTINCT duplicate_of_id
          FROM ag_events
          WHERE is_active = TRUE AND duplicate_of_id IS NOT NULL
        )
      )
    ORDER BY e.start_time ASC, e.id ASC
  `)

  const byId = new Map<string, DedupEventItem>()
  const duplicatesByCanonical = new Map<string, DedupEventItem[]>()
  let deterministic = 0
  let genai = 0

  for (const row of res.rows) {
    const item = mapRowToItem(row)
    byId.set(item.id, item)
    if (item.duplicateOfId) {
      if (item.dedupMethod === 'genai') genai += 1
      else deterministic += 1
      const list = duplicatesByCanonical.get(item.duplicateOfId) ?? []
      list.push(item)
      duplicatesByCanonical.set(item.duplicateOfId, list)
    }
  }

  const groups: DuplicateGroupRecord[] = []
  for (const [canonicalId, duplicates] of duplicatesByCanonical.entries()) {
    const canonical = byId.get(canonicalId)
    if (!canonical) continue
    groups.push({
      groupKey: duplicates[0]?.dedupGroupKey ?? canonicalId,
      canonical,
      duplicates,
    })
  }

  groups.sort((a, b) => a.canonical.startTime.localeCompare(b.canonical.startTime))

  return {
    totalDuplicateEvents: deterministic + genai,
    totalGroups: groups.length,
    byMethod: { deterministic, genai },
    geminiConfigured: Boolean(
      process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim(),
    ),
    groups,
  }
}
