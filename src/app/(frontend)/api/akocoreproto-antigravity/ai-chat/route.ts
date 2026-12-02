import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/current-user'
import { guardApiRoute } from '@/lib/akocoreproto-antigravity/routeGuard'
import { getUserAiConsent } from '@/lib/akocoreproto-antigravity/ai-consent-db'
import { getGenAiResidencyStatus } from '@/lib/akocoreproto-antigravity/genai-client'
import {
  FAMILY_AI_DAILY_LIMIT,
  getFamilyAiQuota,
  isGeminiApiConfigured,
  resolveFamilyAiModel,
  runFamilyAiChat,
  type FamilyAiHistoryMessage,
  type FamilyAiNearbyEventSnippet,
  type FamilyAiQuotaStatus,
} from '@/lib/akocoreproto-antigravity/family-ai-chat'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseHistory(raw: unknown): FamilyAiHistoryMessage[] {
  if (!Array.isArray(raw)) return []
  const result: FamilyAiHistoryMessage[] = []
  for (const item of raw.slice(-8)) {
    if (!isRecord(item)) continue
    if (item.role !== 'user' && item.role !== 'model') continue
    if (typeof item.text !== 'string' || !item.text.trim()) continue
    result.push({ role: item.role, text: item.text.trim().slice(0, 1500) })
  }
  return result
}

function parseNearbyEvents(raw: unknown): FamilyAiNearbyEventSnippet[] {
  if (!Array.isArray(raw)) return []
  const result: FamilyAiNearbyEventSnippet[] = []
  for (const item of raw.slice(0, 12)) {
    if (!isRecord(item) || typeof item.title !== 'string' || !item.title.trim()) continue
    result.push({
      title: item.title.trim().slice(0, 140),
      ...(typeof item.venue === 'string' && item.venue.trim()
        ? { venue: item.venue.trim().slice(0, 100) }
        : {}),
      ...(typeof item.city === 'string' && item.city.trim()
        ? { city: item.city.trim().slice(0, 40) }
        : {}),
      ...(typeof item.time === 'string' && item.time.trim()
        ? { time: item.time.trim().slice(0, 80) }
        : {}),
      ...(typeof item.ageGroup === 'string' && item.ageGroup.trim()
        ? { ageGroup: item.ageGroup.trim().slice(0, 40) }
        : {}),
      ...(typeof item.price === 'string' && item.price.trim()
        ? { price: item.price.trim().slice(0, 40) }
        : {}),
      ...(typeof item.distanceKm === 'number' && Number.isFinite(item.distanceKm)
        ? { distanceKm: Math.round(item.distanceKm * 10) / 10 }
        : {}),
    })
  }
  return result
}

export async function GET(request: NextRequest) {
  const denied = guardApiRoute(request, {
    requireBearer: false,
    allowFinlandWithoutBearer: true,
  })
  if (denied) return denied

  try {
    const viewer = await getCurrentUser()
    if (!viewer) {
      return NextResponse.json({ error: 'Kirjautuminen vaaditaan.' }, { status: 401 })
    }
    const [quota, consent] = await Promise.all([
      getFamilyAiQuota(String(viewer.id)),
      getUserAiConsent(String(viewer.id)),
    ])
    return NextResponse.json(
      {
        quota,
        consent,
        configured: isGeminiApiConfigured(),
        model: resolveFamilyAiModel(),
        residency: getGenAiResidencyStatus(),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('GET /api/akocoreproto-antigravity/ai-chat error:', error)
    return NextResponse.json(
      { error: 'AI-kiintiön tarkistus epäonnistui.' },
      { status: 500 },
    )
  }
}

export async function POST(request: NextRequest) {
  const denied = guardApiRoute(request, {
    requireBearer: false,
    allowFinlandWithoutBearer: true,
  })
  if (denied) return denied

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Pyynnön JSON-runko ei kelpaa.' }, { status: 400 })
  }

  if (!isRecord(body) || typeof body.message !== 'string' || !body.message.trim()) {
    return NextResponse.json({ error: 'Viesti puuttuu.' }, { status: 400 })
  }

  const message = body.message.trim()
  if (message.length > 1500) {
    return NextResponse.json(
      { error: 'Viesti on liian pitkä (enintään 1500 merkkiä).' },
      { status: 400 },
    )
  }

  try {
    const viewer = await getCurrentUser()
    if (!viewer) {
      return NextResponse.json({ error: 'Kirjautuminen vaaditaan.' }, { status: 401 })
    }

    const consent = await getUserAiConsent(String(viewer.id))
    if (consent.status !== 'accepted') {
      return NextResponse.json(
        {
          error:
            'Hyväksy ensin Gemini AI -tietojenkäsittelyn suostumus Yhteisö-näkymässä ennen viestien lähettämistä.',
          consentRequired: true,
          consent,
        },
        { status: 403, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const result = await runFamilyAiChat({
      userId: String(viewer.id),
      rawFamilyProfile: viewer.familyProfile,
      message,
      history: parseHistory(body.history),
      nearbyEvents: parseNearbyEvents(body.nearbyEvents),
    })

    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    const typed = error as Error & { statusCode?: number; quota?: FamilyAiQuotaStatus }
    if (typed.statusCode === 429) {
      return NextResponse.json(
        {
          error: `Päiväkiintiösi (${FAMILY_AI_DAILY_LIMIT} kysymystä / 24 h) on täynnä. Voit jatkaa jälleen kun vanhin pyyntö vanhenee 24 tunnin jälkeen.`,
          quota: typed.quota,
        },
        { status: 429, headers: { 'Cache-Control': 'no-store' } },
      )
    }
    if (typed.statusCode === 503) {
      return NextResponse.json(
        { error: typed.message, quota: typed.quota },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      )
    }
    console.error('POST /api/akocoreproto-antigravity/ai-chat error:', error)
    return NextResponse.json(
      { error: 'AI-vastauksen haku epäonnistui. Yritä hetken kuluttua uudelleen.' },
      { status: 500 },
    )
  }
}
