import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/current-user'
import { guardApiRoute } from '@/lib/akocoreproto-antigravity/routeGuard'
import {
  CURRENT_AI_CONSENT_POLICY_VERSION,
  getUserAiConsent,
  resetUserAiConsent,
  setUserAiConsent,
} from '@/lib/akocoreproto-antigravity/ai-consent-db'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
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
    const consent = await getUserAiConsent(String(viewer.id))
    return NextResponse.json(consent, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('GET /api/akocoreproto-antigravity/ai-consent error:', error)
    return NextResponse.json(
      { error: 'AI-suostumuksen tarkistus epäonnistui.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}

export async function PUT(request: NextRequest) {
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

  const rawStatus = isRecord(body) && typeof body.status === 'string' ? body.status.trim() : ''
  if (rawStatus !== 'accepted' && rawStatus !== 'declined' && rawStatus !== 'pending') {
    return NextResponse.json(
      { error: 'Virheellinen suostumuksen tila.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    const viewer = await getCurrentUser()
    if (!viewer) {
      return NextResponse.json({ error: 'Kirjautuminen vaaditaan.' }, { status: 401 })
    }

    if (rawStatus === 'pending') {
      await resetUserAiConsent(String(viewer.id))
      return NextResponse.json(
        {
          status: 'pending',
          policyVersion: CURRENT_AI_CONSENT_POLICY_VERSION,
          updatedAt: null,
        },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const updated = await setUserAiConsent(String(viewer.id), rawStatus)
    return NextResponse.json(updated, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('PUT /api/akocoreproto-antigravity/ai-consent error:', error)
    return NextResponse.json(
      { error: 'AI-suostumuksen tallennus epäonnistui.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
