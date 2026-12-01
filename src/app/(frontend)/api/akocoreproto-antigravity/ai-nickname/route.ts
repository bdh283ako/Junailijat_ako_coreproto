import { GoogleGenAI } from '@google/genai'
import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/current-user'
import {
  claimAnonymousNickname,
  getUserAnonymousNickname,
  listTakenAnonymousNicknames,
  normalizeAnonymousNicknameKey,
} from '@/lib/akocoreproto-antigravity/anonymous-nicknames-db'
import {
  isGeminiApiConfigured,
  resolveFamilyAiModel,
} from '@/lib/akocoreproto-antigravity/family-ai-chat'
import { guardApiRoute } from '@/lib/akocoreproto-antigravity/routeGuard'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const FALLBACK_PREFIXES = [
  'Bambino',
  'Nonno',
  'Mamma',
  'Signora',
  'Zio',
  'Cappuccino',
  'Tralalero',
  'Pizzaiolo',
  'Espresso',
  'Pasta',
] as const

const FALLBACK_SUFFIXES_BY_THEME: Record<string, readonly string[]> = {
  musiikki: ['Muskariini', 'Laulucini', 'Rytmitoni'],
  ulkoilu: ['Puistocini', 'Kurahousuni', 'Pulkkino'],
  luonto: ['Metsäroni', 'Retkitoni', 'Nuotiocini'],
  uinti: ['Polskino', 'Uimarengini', 'Vesipeto'],
  kirjasto: ['Satucini', 'Lorutoni', 'Kirjastino'],
  ruoka: ['Pastaroni', 'Pullacini', 'Kokkino'],
  pelit: ['Legotoni', 'Noppacini', 'Leikkino'],
  perhekahvilat: ['Kahvilino', 'Vaunutoni', 'Lattebambino'],
}

const DEFAULT_FALLBACK_SUFFIXES = [
  'Rattaatoni',
  'Taaperino',
  'Hiekkalaatikko',
  'Kurahousuni',
  'Vaunucini',
] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function buildFallbackNickname(hints: {
  area?: string
  activities: string[]
  seed?: number
}): { nickname: string; motto: string } {
  const roll =
    typeof hints.seed === 'number' && Number.isFinite(hints.seed)
      ? Math.abs(Math.floor(hints.seed))
      : Math.floor(Math.random() * 1000)

  const prefix = FALLBACK_PREFIXES[roll % FALLBACK_PREFIXES.length]
  const activityBlob = hints.activities.join(' ').toLowerCase()
  let suffixPool: readonly string[] = DEFAULT_FALLBACK_SUFFIXES

  if (/musiik|muskar/.test(activityBlob)) suffixPool = FALLBACK_SUFFIXES_BY_THEME.musiikki
  else if (/ulkoil|puist/.test(activityBlob)) suffixPool = FALLBACK_SUFFIXES_BY_THEME.ulkoilu
  else if (/luont|retk|eläin/.test(activityBlob)) suffixPool = FALLBACK_SUFFIXES_BY_THEME.luonto
  else if (/uint|vesi/.test(activityBlob)) suffixPool = FALLBACK_SUFFIXES_BY_THEME.uinti
  else if (/kirjast|satu|luke/.test(activityBlob)) suffixPool = FALLBACK_SUFFIXES_BY_THEME.kirjasto
  else if (/ruoa|leivon|kokk/.test(activityBlob)) suffixPool = FALLBACK_SUFFIXES_BY_THEME.ruoka
  else if (/peli|leikk/.test(activityBlob)) suffixPool = FALLBACK_SUFFIXES_BY_THEME.pelit
  else if (/kahvil|vertais/.test(activityBlob)) suffixPool = FALLBACK_SUFFIXES_BY_THEME.perhekahvilat

  const suffix = suffixPool[(roll >> 2) % suffixPool.length]
  return {
    nickname: `${prefix} ${suffix}`,
    motto: 'La Famiglia kokoontuu aina lähipuistossa — ja kukaan ei jää ilman kahvia.',
  }
}

function sanitizeNickname(raw: string, forbiddenTokens: string[]): string | null {
  const cleaned = raw
    .replace(/["'`\r\n]/g, ' ')
    .replace(/[^a-zA-ZåäöÅÄÖ0-9 _-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 28)

  if (cleaned.length < 4) return null
  const lower = cleaned.toLowerCase()
  for (const token of forbiddenTokens) {
    if (token.length >= 3 && lower.includes(token)) {
      return null
    }
  }
  return cleaned
}

function ensureUniqueCandidate(
  baseNickname: string,
  takenNormalized: ReadonlySet<string>,
): string {
  const trimmed = baseNickname.trim().slice(0, 28)
  if (!takenNormalized.has(normalizeAnonymousNicknameKey(trimmed))) {
    return trimmed
  }
  for (let attempt = 2; attempt <= 99; attempt += 1) {
    const suffix = ` ${attempt}`
    const candidate = `${trimmed.slice(0, Math.max(4, 28 - suffix.length)).trim()}${suffix}`
    if (!takenNormalized.has(normalizeAnonymousNicknameKey(candidate))) {
      return candidate
    }
  }
  const randomTag = ` ${Math.floor(100 + Math.random() * 899)}`
  return `${trimmed.slice(0, 23).trim()}${randomTag}`
}

export async function GET(request: NextRequest) {
  const denied = guardApiRoute(request, {
    requireBearer: false,
    allowFinlandWithoutBearer: true,
  })
  if (denied) return denied

  const viewer = await getCurrentUser()
  if (!viewer) {
    return NextResponse.json(
      { ok: false, error: 'Kirjautuminen vaaditaan.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    const record = await getUserAnonymousNickname(String(viewer.id))
    return NextResponse.json(
      {
        ok: true,
        nickname: record?.nickname ?? null,
        hasChatted: record?.hasChatted ?? false,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.warn('[ai-nickname] GET failed:', error instanceof Error ? error.message : error)
    return NextResponse.json(
      { ok: true, nickname: null, hasChatted: false },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  }
}

export async function POST(request: NextRequest) {
  const denied = guardApiRoute(request, {
    requireBearer: false,
    allowFinlandWithoutBearer: true,
  })
  if (denied) return denied

  const viewer = await getCurrentUser()
  if (!viewer) {
    return NextResponse.json(
      { ok: false, error: 'Kirjautuminen vaaditaan.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  let body: Record<string, unknown> = {}
  try {
    const parsed = (await request.json()) as unknown
    if (isRecord(parsed)) body = parsed
  } catch {
    // Optional JSON body
  }

  const viewerId = String(viewer.id)

  // Explicit claim / rename / mark-as-chatted with strict global uniqueness check
  if (body.action === 'claim') {
    const requested = typeof body.nickname === 'string' ? body.nickname : ''
    const markChatted = Boolean(body.markChatted)
    const claimResult = await claimAnonymousNickname(viewerId, requested, { markChatted })
    if (!claimResult.ok) {
      return NextResponse.json(
        {
          ok: false,
          conflict: claimResult.conflict,
          error: claimResult.error,
        },
        {
          status: claimResult.conflict ? 409 : 400,
          headers: { 'Cache-Control': 'no-store' },
        },
      )
    }
    return NextResponse.json(
      {
        ok: true,
        nickname: claimResult.nickname,
        hasChatted: claimResult.hasChatted,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const taken = await listTakenAnonymousNicknames(viewerId).catch(() => ({
    normalizedSet: new Set<string>(),
    displaySamples: [] as string[],
  }))

  const savedProfile = isRecord(viewer.familyProfile) ? viewer.familyProfile : {}
  const homeCity =
    (typeof body.homeCity === 'string' && body.homeCity.trim()) ||
    (typeof savedProfile.homeCity === 'string' && savedProfile.homeCity.trim()) ||
    'Pääkaupunkiseutu'
  const area =
    (typeof body.area === 'string' && body.area.trim()) ||
    (typeof savedProfile.area === 'string' && savedProfile.area.trim()) ||
    ''

  const ageGroups: string[] = Array.isArray(body.ageGroups)
    ? body.ageGroups.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).slice(0, 5)
    : Array.isArray(savedProfile.children)
      ? savedProfile.children
          .filter(isRecord)
          .map((c) => (typeof c.group === 'string' ? c.group : typeof c.ageGroup === 'string' ? c.ageGroup : ''))
          .filter(Boolean)
          .slice(0, 5)
      : []

  const activities: string[] = Array.isArray(body.favoriteActivities)
    ? body.favoriteActivities
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .slice(0, 5)
    : isRecord(savedProfile.defaultPreset) && Array.isArray(savedProfile.defaultPreset.favoriteActivities)
      ? savedProfile.defaultPreset.favoriteActivities
          .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
          .slice(0, 5)
      : []

  const previousNickname =
    typeof body.previousNickname === 'string' ? body.previousNickname.trim().slice(0, 40) : ''

  // Never allow real surname/email fragments to leak into an anonymous nickname
  const forbiddenTokens: string[] = []
  if (typeof viewer.email === 'string') {
    const localPart = viewer.email.split('@')[0]?.toLowerCase()
    if (localPart) forbiddenTokens.push(localPart)
  }
  if (typeof savedProfile.familyName === 'string') {
    for (const part of savedProfile.familyName.toLowerCase().split(/\s+/)) {
      if (part.length >= 4 && part !== 'perhe') forbiddenTokens.push(part)
    }
  }

  if (!isGeminiApiConfigured()) {
    const fallback = buildFallbackNickname({ area, activities })
    const uniqueNick = ensureUniqueCandidate(fallback.nickname, taken.normalizedSet)
    const claimed = await claimAnonymousNickname(viewerId, uniqueNick, { markChatted: false }).catch(
      () => null,
    )
    return NextResponse.json(
      {
        ok: true,
        nickname: claimed && claimed.ok ? claimed.nickname : uniqueNick,
        motto: fallback.motto,
        source: 'fallback' as const,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim()
    if (!apiKey) throw new Error('GEMINI_API_KEY puuttuu')
    const ai = new GoogleGenAI({ apiKey })
    const model = resolveFamilyAiModel()

    const avoidList = [
      ...(previousNickname ? [previousNickname] : []),
      ...taken.displaySamples.slice(0, 15),
    ]

    const prompt = [
      'Keksi YKSI hauska, anonyymi ja perheystävällinen nimimerkki suomalaisen lapsiperheen yhteisökeskusteluun.',
      'Tyyli: yhdistä hassunhauska "Italian Brainrot" -rytmiikka (esim. -ini, -oni, -ero, Tralalero, Cappuccino, Bambino) lämpimään italialaiseen "La Famiglia" -perhekulttuuriin (yhteiset ateriat, Nonna/Nonno, Mamma, Zio, lähipuisto, rattaat, kurahousut, muskari).',
      'Peilaa nimimerkkiä kevyesti näihin anonyymeihin profiilivihjeisiin (älä käytä oikeita henkilönimiä äläkä osoitteita):',
      `- Kunta/alue (karkea): ${area || homeCity}`,
      `- Lasten ikäryhmät: ${ageGroups.length > 0 ? ageGroups.join(', ') : 'lapsiperhe'}`,
      `- Kiinnostukset: ${activities.length > 0 ? activities.join(', ') : 'puistot, kahvit, arki'}`,
      avoidList.length > 0
        ? `- Vältä näitä jo käytössä olevia nimimerkkejä: ${avoidList.map((n) => `"${n}"`).join(', ')}`
        : '',
      '',
      'Palauta VAIN validi JSON-objekti muodossa:',
      '{"nickname": "2 sanaa, max 26 merkkiä, esim. Nonno Rattaatoni", "motto": "1 lyhyt lämminhenkinen La Famiglia -lause suomeksi, max 95 merkkiä"}',
    ]
      .filter(Boolean)
      .join('\n')

    const response = await ai.models.generateContent({
      model,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: {
        temperature: 1.0,
        maxOutputTokens: 160,
        responseMimeType: 'application/json',
      },
    })

    const rawText = (response.text ?? '').trim()
    const parsed = JSON.parse(rawText) as { nickname?: unknown; motto?: unknown }
    const sanitized =
      typeof parsed.nickname === 'string'
        ? sanitizeNickname(parsed.nickname, forbiddenTokens)
        : null
    const motto =
      typeof parsed.motto === 'string' && parsed.motto.trim()
        ? parsed.motto.trim().slice(0, 110)
        : 'La Famiglia pitää yhtä — myös kurakelillä.'

    if (!sanitized) {
      throw new Error('Nimimerkki ei läpäissyt validointia')
    }

    const uniqueNick = ensureUniqueCandidate(sanitized, taken.normalizedSet)
    const claimed = await claimAnonymousNickname(viewerId, uniqueNick, { markChatted: false }).catch(
      () => null,
    )

    return NextResponse.json(
      {
        ok: true,
        nickname: claimed && claimed.ok ? claimed.nickname : uniqueNick,
        motto,
        source: 'gemini' as const,
        model,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.warn('[ai-nickname] Gemini fallback:', error instanceof Error ? error.message : error)
    const fallback = buildFallbackNickname({ area, activities })
    const uniqueNick = ensureUniqueCandidate(fallback.nickname, taken.normalizedSet)
    const claimed = await claimAnonymousNickname(viewerId, uniqueNick, { markChatted: false }).catch(
      () => null,
    )
    return NextResponse.json(
      {
        ok: true,
        nickname: claimed && claimed.ok ? claimed.nickname : uniqueNick,
        motto: fallback.motto,
        source: 'fallback' as const,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
