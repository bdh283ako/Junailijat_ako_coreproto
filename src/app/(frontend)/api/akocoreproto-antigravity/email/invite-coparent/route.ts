import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/current-user'
import { guardApiRoute } from '@/lib/akocoreproto-antigravity/routeGuard'
import {
  isValidEmailAddress,
  sendCoParentInviteEmail,
} from '@/lib/akocoreproto-antigravity/email'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function resolveSiteUrl(request: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  if (configured) return configured.replace(/\/+$/, '')
  return request.nextUrl.origin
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
      { error: 'Kirjautuminen vaaditaan.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { error: 'Pyynnön JSON-runko ei kelpaa.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  if (!isRecord(body)) {
    return NextResponse.json(
      { error: 'Virheellinen pyyntö.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const toEmail = typeof body.toEmail === 'string' ? body.toEmail.trim() : ''
  const inviteeName =
    typeof body.inviteeName === 'string' && body.inviteeName.trim()
      ? body.inviteeName.trim().slice(0, 80)
      : 'Vanhempi'
  const inviterName =
    typeof body.inviterName === 'string' && body.inviterName.trim()
      ? body.inviterName.trim().slice(0, 80)
      : 'PerhePiiri-käyttäjä'
  const familyName =
    typeof body.familyName === 'string' && body.familyName.trim()
      ? body.familyName.trim().slice(0, 80)
      : 'Perheprofiili'
  const inviteCode =
    typeof body.inviteCode === 'string' && body.inviteCode.trim()
      ? body.inviteCode.trim().slice(0, 64)
      : ''

  if (!isValidEmailAddress(toEmail)) {
    return NextResponse.json(
      { error: 'Anna kelvollinen vastaanottajan sähköpostiosoite.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  if (!inviteCode) {
    return NextResponse.json(
      { error: 'Kutsukoodi puuttuu.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    const result = await sendCoParentInviteEmail({
      userId: String(viewer.id),
      toEmail,
      inviteeName,
      inviterName,
      familyName,
      inviteCode,
      siteUrl: `${resolveSiteUrl(request)}/akotestaa/shellproto`,
    })

    return NextResponse.json(
      {
        ok: true,
        ...result,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    const statusCode =
      typeof error === 'object' && error !== null && 'statusCode' in error
        ? Number((error as { statusCode?: number }).statusCode) || 500
        : 500
    console.error('POST /api/akocoreproto-antigravity/email/invite-coparent error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Kutsusähköpostin lähetys epäonnistui.',
      },
      { status: statusCode, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
