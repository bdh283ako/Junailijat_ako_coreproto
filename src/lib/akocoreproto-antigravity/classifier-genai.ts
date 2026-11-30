import { createHash } from 'node:crypto'
import { GoogleGenAI, Type, type Schema } from '@google/genai'
import type {
  CanonicalEvent,
  ClassificationMethod,
  ClassifierDecisionCategory,
  ContentCategory,
} from './types'

export const DEFAULT_GEMINI_CLASSIFIER_MODEL = 'gemini-2.5-flash-lite'
export const FALLBACK_GEMINI_CLASSIFIER_MODEL = 'gemini-3.5-flash-lite'
export const DEFAULT_GENAI_BATCH_SIZE = 15
export const DEFAULT_GENAI_MAX_EVENTS_PER_SYNC = 15
export const DEFAULT_GENAI_TIMEOUT_MS = 15_000

export interface ClassificationHashInput {
  title: string
  description: string | null
  themes: readonly string[]
  ageGroup: string
}

export interface CachedClassificationRecord {
  classificationHash: string
  contentCategory: ContentCategory
  classificationTags: string[]
  classificationMethod: ClassificationMethod
  classificationReason: string | null
}

export interface GenAiVerdict {
  id: string
  include: boolean
  category: ClassifierDecisionCategory
  tags: string[]
  reason: string
}

export interface GenAiClassifierOptions {
  apiKey?: string
  model?: string
  batchSize?: number
  /** Maximum uncached gray-area events sent to Gemini in a single awaited sync call (Vercel serverless timeout guard). */
  maxEventsPerSync?: number
  timeoutMs?: number
}

export interface GenAiClassificationStats {
  grayAreaCandidates: number
  cacheHits: number
  genAiClassified: number
  genAiRejected: number
  fallbackCount: number
  deferredCount: number
  model: string
  fallbackReason?: string
}

export interface GenAiClassificationResult {
  events: CanonicalEvent[]
  stats: GenAiClassificationStats
}

const SYSTEM_INSTRUCTION = `Olet Junailijat-perhesovelluksen tapahtumaluokittelija.
Luokittelet VAIN ilmoituksen sisällön ja kohderyhmän — älä koskaan muuta tai arvaa osoitteita, koordinaatteja tai aikoja.

Noudata näitä pakollisia liiketoimintasääntöjä täsmällisesti:
1. "hylatty" (include=false): Pelkästään aikuisille tai ikäihmisille suunnatut palvelut, joissa ei ole alkuperäistä lapsi-, nuoriso- tai perhekohderyhmää (esim. aikuisten päihde-, rahapeli-, velka- tai sairausvertaistuki, seniorikerhot).
2. "tuki-ja-mielenterveys" (include=true): Nuorten mielenterveystyö (mukaan lukien itsemurhariski ja -ehkäisy), läheisten itsemurhaan liittyvä vertaistuki/surutyö sekä lapsiperheiden kriisi-, ero-, vanhemmuus- ja tukipalvelut.
3. "perhe-ja-harrastus" (include=true): Lapsiperheiden, lasten ja nuorten tapahtumat, harrastukset, kerhot, leirit, kurssit sekä avoimet perhekahvilat ja kohtaamispaikat.

Palauta jokaiselle syötteen id:lle täsmälleen yksi arvio JSON-skeeman mukaisesti. Pidä "reason" lyhyenä suomenkielisenä perusteluna (max 120 merkkiä) ja "tags" 1–4 lyhyenä suomenkielisenä avainsanana.`

const BATCH_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    results: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          include: { type: Type.BOOLEAN },
          category: {
            type: Type.STRING,
            enum: ['perhe-ja-harrastus', 'tuki-ja-mielenterveys', 'hylatty'],
          },
          tags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          reason: { type: Type.STRING },
        },
        required: ['id', 'include', 'category', 'tags', 'reason'],
      },
    },
  },
  required: ['results'],
}

/**
 * Deterministic SHA-256 content hash used to avoid redundant Gemini API calls when an
 * event's semantic text has not changed between sync runs.
 */
export function computeClassificationHash(
  input: ClassificationHashInput,
): string {
  const canonical = JSON.stringify({
    title: input.title.trim().toLowerCase(),
    description: (input.description ?? '').trim().toLowerCase(),
    themes: [...input.themes].map((t) => t.trim().toLowerCase()).sort(),
    ageGroup: input.ageGroup.trim().toLowerCase(),
  })
  return createHash('sha256').update(canonical).digest('hex')
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`GENAI_TIMEOUT_${timeoutMs}MS`))
    }, timeoutMs)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

function isValidVerdict(value: unknown): value is GenAiVerdict {
  if (!value || typeof value !== 'object') return false
  const obj = value as Record<string, unknown>
  return (
    typeof obj.id === 'string' &&
    typeof obj.include === 'boolean' &&
    (obj.category === 'perhe-ja-harrastus' ||
      obj.category === 'tuki-ja-mielenterveys' ||
      obj.category === 'hylatty') &&
    Array.isArray(obj.tags) &&
    typeof obj.reason === 'string'
  )
}

function formatShortGenAiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  if (/NOT_FOUND|404/.test(raw)) return 'GenAI-mallia ei löytynyt (404)'
  if (/GENAI_TIMEOUT/.test(raw)) return 'GenAI-aikakatkaisu'
  if (/429|RESOURCE_EXHAUSTED/.test(raw)) return 'GenAI-kiintiö täynnä (429)'
  return raw.replace(/\s+/g, ' ').slice(0, 80)
}

function isModelNotFoundError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err)
  return /NOT_FOUND|404/.test(raw) && /model/i.test(raw)
}

function applyFallback(
  event: CanonicalEvent,
  reasonSuffix: string,
): CanonicalEvent {
  const baseReason =
    event.classificationReason ||
    'Deterministinen varaluokittelu'
  return {
    ...event,
    classificationMethod: 'deterministic-fallback',
    classificationReason: `${baseReason} (${reasonSuffix})`,
    needsGenAiClassification: false,
  }
}

async function classifySingleBatch(
  client: GoogleGenAI,
  model: string,
  batch: CanonicalEvent[],
  timeoutMs: number,
): Promise<Map<string, GenAiVerdict>> {
  const payloadItems = batch.map((event) => ({
    id: event.id,
    title: event.title,
    description: (event.description ?? '').slice(0, 600),
    ageGroup: event.ageGroup,
    tags: event.tags.slice(0, 12),
  }))

  const prompt = `Luokittele seuraavat ${payloadItems.length} ilmoitusta:\n${JSON.stringify(payloadItems)}`

  const response = await withTimeout(
    client.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: BATCH_RESPONSE_SCHEMA,
        temperature: 0,
      },
    }),
    timeoutMs,
  )

  const rawText = response.text?.trim() ?? ''
  if (!rawText) {
    throw new Error('GENAI_EMPTY_RESPONSE')
  }

  const parsed = JSON.parse(rawText) as { results?: unknown[] }
  if (!Array.isArray(parsed.results)) {
    throw new Error('GENAI_INVALID_SCHEMA')
  }

  const verdicts = new Map<string, GenAiVerdict>()
  for (const item of parsed.results) {
    if (!isValidVerdict(item)) continue
    verdicts.set(item.id, {
      id: item.id,
      include: item.include,
      category: item.category,
      tags: item.tags
        .filter((t): t is string => typeof t === 'string' && t.trim() !== '')
        .map((t) => t.trim().toLowerCase())
        .slice(0, 6),
      reason: item.reason.trim().slice(0, 220),
    })
  }

  return verdicts
}

/**
 * Classifies gray-area events (`needsGenAiClassification === true`) in background sync
 * using Gemini Structured Output (`@google/genai`).
 *
 * - Reuses cached `'genai'` classifications from PostgreSQL when `classificationHash` matches.
 * - Falls back cleanly to Phase 2 deterministic classification (`deterministic-fallback`)
 *   when `GEMINI_API_KEY` is missing or the API call fails/times out.
 * - Never modifies geo, coordinates, addresses, or timestamps.
 */
export async function classifyGrayAreaEvents(
  events: CanonicalEvent[],
  cachedByHash: ReadonlyMap<string, CachedClassificationRecord>,
  options: GenAiClassifierOptions = {},
): Promise<GenAiClassificationResult> {
  const model =
    options.model?.trim() ||
    process.env.GEMINI_CLASSIFIER_MODEL?.trim() ||
    DEFAULT_GEMINI_CLASSIFIER_MODEL
  const apiKey =
    options.apiKey?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    ''
  const batchSize = Math.max(
    1,
    Math.min(15, options.batchSize ?? DEFAULT_GENAI_BATCH_SIZE),
  )
  const envMaxPerSync = Number.parseInt(
    process.env.GENAI_MAX_EVENTS_PER_SYNC?.trim() ?? '',
    10,
  )
  const maxEventsPerSync = Math.max(
    1,
    Math.min(
      50,
      options.maxEventsPerSync ??
        (Number.isFinite(envMaxPerSync) && envMaxPerSync > 0
          ? envMaxPerSync
          : DEFAULT_GENAI_MAX_EVENTS_PER_SYNC),
    ),
  )
  const timeoutMs = options.timeoutMs ?? DEFAULT_GENAI_TIMEOUT_MS

  const grayCandidates: CanonicalEvent[] = []
  const outputById = new Map<string, CanonicalEvent>()

  let cacheHits = 0
  let genAiClassified = 0
  let genAiRejected = 0
  let fallbackCount = 0
  let deferredCount = 0
  let fallbackReason: string | undefined

  // 1. Pass deterministic events straight through & resolve DB hash cache hits first.
  for (const event of events) {
    const hash =
      event.classificationHash ??
      computeClassificationHash({
        title: event.title,
        description: event.description,
        themes: event.tags,
        ageGroup: event.ageGroup,
      })
    const eventWithHash: CanonicalEvent = {
      ...event,
      classificationHash: hash,
    }

    if (!eventWithHash.needsGenAiClassification) {
      outputById.set(eventWithHash.id, {
        ...eventWithHash,
        needsGenAiClassification: false,
      })
      continue
    }

    const cached = cachedByHash.get(hash)
    if (cached && cached.classificationMethod === 'genai') {
      cacheHits += 1
      outputById.set(eventWithHash.id, {
        ...eventWithHash,
        contentCategory: cached.contentCategory,
        classificationTags: cached.classificationTags,
        classificationMethod: 'genai',
        classificationReason: cached.classificationReason,
        needsGenAiClassification: false,
      })
      continue
    }

    grayCandidates.push(eventWithHash)
  }

  // 2. If GEMINI_API_KEY is missing, degrade gracefully to deterministic-fallback.
  if (grayCandidates.length > 0 && !apiKey) {
    fallbackReason = 'GEMINI_API_KEY puuttuu'
    for (const candidate of grayCandidates) {
      fallbackCount += 1
      outputById.set(
        candidate.id,
        applyFallback(candidate, 'varasääntö: GEMINI_API_KEY puuttuu'),
      )
    }
  } else if (grayCandidates.length > 0) {
    // Bound uncached Gemini calls per awaited sync invocation so serverless functions
    // (e.g. Vercel Hobby maxDuration=60) finish deterministically without fire-and-forget.
    // Deferred items stay `deterministic-fallback` so the next sync picks them up automatically.
    const candidatesThisRun = grayCandidates.slice(0, maxEventsPerSync)
    const deferredCandidates = grayCandidates.slice(maxEventsPerSync)
    for (const deferred of deferredCandidates) {
      deferredCount += 1
      fallbackCount += 1
      outputById.set(
        deferred.id,
        applyFallback(
          deferred,
          `varasääntö: eräraja (${maxEventsPerSync} kpl / ajo) täynnä — luokitellaan seuraavassa synkronoinnissa`,
        ),
      )
    }

    const client = new GoogleGenAI({ apiKey })
    let activeModel = model

    for (let i = 0; i < candidatesThisRun.length; i += batchSize) {
      const batch = candidatesThisRun.slice(i, i + batchSize)
      try {
        let verdicts: Map<string, GenAiVerdict>
        try {
          verdicts = await classifySingleBatch(client, activeModel, batch, timeoutMs)
        } catch (firstErr) {
          if (
            isModelNotFoundError(firstErr) &&
            activeModel !== FALLBACK_GEMINI_CLASSIFIER_MODEL &&
            !options.model?.trim() &&
            !process.env.GEMINI_CLASSIFIER_MODEL?.trim()
          ) {
            activeModel = FALLBACK_GEMINI_CLASSIFIER_MODEL
            verdicts = await classifySingleBatch(client, activeModel, batch, timeoutMs)
          } else {
            throw firstErr
          }
        }

        for (const candidate of batch) {
          const verdict = verdicts.get(candidate.id)
          if (!verdict) {
            fallbackCount += 1
            outputById.set(
              candidate.id,
              applyFallback(candidate, 'varasääntö: puuttuva GenAI-vastaus'),
            )
            continue
          }

          if (!verdict.include || verdict.category === 'hylatty') {
            genAiRejected += 1
            // Exclude rejected adult-only items from active persisted events.
            continue
          }

          genAiClassified += 1
          outputById.set(candidate.id, {
            ...candidate,
            contentCategory: verdict.category,
            classificationTags:
              verdict.tags.length > 0
                ? verdict.tags
                : candidate.classificationTags,
            classificationMethod: 'genai',
            classificationReason: verdict.reason || candidate.classificationReason,
            needsGenAiClassification: false,
          })
        }
      } catch (err) {
        const shortErr = formatShortGenAiError(err)
        fallbackReason = shortErr
        for (const candidate of batch) {
          fallbackCount += 1
          outputById.set(
            candidate.id,
            applyFallback(candidate, `varasääntö: ${shortErr}`),
          )
        }
      }
    }

    return {
      events: events
        .map((original) => outputById.get(original.id))
        .filter((item): item is CanonicalEvent => Boolean(item)),
      stats: {
        grayAreaCandidates: grayCandidates.length + cacheHits,
        cacheHits,
        genAiClassified,
        genAiRejected,
        fallbackCount,
        deferredCount,
        model: activeModel,
        ...(fallbackReason ? { fallbackReason } : {}),
      },
    }
  }

  const finalEvents: CanonicalEvent[] = []
  for (const original of events) {
    const resolved = outputById.get(original.id)
    if (resolved) finalEvents.push(resolved)
  }

  return {
    events: finalEvents,
    stats: {
      grayAreaCandidates: grayCandidates.length + cacheHits,
      cacheHits,
      genAiClassified,
      genAiRejected,
      fallbackCount,
      deferredCount,
      model,
      ...(fallbackReason ? { fallbackReason } : {}),
    },
  }
}
