import { NextRequest, NextResponse } from 'next/server'
import {
  getEmailConfigStatus,
  isValidEmailAddress,
  sendSupportTestEmail,
} from '@/lib/akocoreproto-antigravity/email'
import { requireTukiApiAccess } from '@/lib/akocoreproto-antigravity/tuki-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function resolveSiteUrl(request: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  if (configured) return configured.replace(/\/+$/, '')
  return request.nextUrl.origin
}

export async function GET(request: NextRequest) {
  const guard = await requireTukiApiAccess(request)
  if (!guard.ok) return guard.response

  return NextResponse.json(
    {
      ok: true,
      config: getEmailConfigStatus(),
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  )
}

export async function POST(request: NextRequest) {
  const guard = await requireTukiApiAccess(request)
  if (!guard.ok) return guard.response

  try {
    let requestedTo = ''
    try {
      const body = (await request.json()) as { toEmail?: unknown }
      if (typeof body?.toEmail === 'string') {
        requestedTo = body.toEmail.trim()
      }
    } catch {
      // Optional body — default to authenticated support actor's email
    }

    const toEmail = requestedTo || guard.actor.email
    if (!isValidEmailAddress(toEmail)) {
      return NextResponse.json(
        { error: 'Anna kelvollinen vastaanottajan sähköpostiosoite.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const result = await sendSupportTestEmail({
      actorId: guard.actor.email,
      toEmail,
      siteUrl: resolveSiteUrl(request),
    })

    return NextResponse.json(
      {
        ok: true,
        toEmail,
        ...result,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    const statusCode =
      typeof error === 'object' && error !== null && 'statusCode' in error
        ? Number((error as { statusCode?: number }).statusCode) || 500
        : 500
    console.error('POST /api/akocoreproto-antigravity/tuki/test-email error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Testisähköpostin lähetys epäonnistui.',
      },
      { status: statusCode, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
