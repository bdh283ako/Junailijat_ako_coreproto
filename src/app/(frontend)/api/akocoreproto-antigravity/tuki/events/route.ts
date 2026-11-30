import { NextRequest, NextResponse } from 'next/server'
import {
  listAdminEventsForModeration,
  moderateAdminEvent,
} from '@/lib/akocoreproto-antigravity/db/adminRepository'
import { requireTukiApiAccess } from '@/lib/akocoreproto-antigravity/tuki-auth'
import type { ContentCategory } from '@/lib/akocoreproto-antigravity/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const guard = await requireTukiApiAccess(request)
  if (!guard.ok) return guard.response

  const q = request.nextUrl.searchParams.get('q')?.trim() || undefined
  const includeInactive =
    request.nextUrl.searchParams.get('includeInactive') !== 'false'
  const parsedLimit = Number.parseInt(
    request.nextUrl.searchParams.get('limit') || '40',
    10,
  )
  const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 40

  try {
    const events = await listAdminEventsForModeration({
      q,
      includeInactive,
      limit,
    })
    return NextResponse.json(
      { events, total: events.length },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('GET /api/akocoreproto-antigravity/tuki/events error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Tapahtumien moderointilistan haku epäonnistui.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}

export async function PATCH(request: NextRequest) {
  const guard = await requireTukiApiAccess(request)
  if (!guard.ok) return guard.response

  let body: Record<string, unknown>
  try {
    const parsed = (await request.json()) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Invalid JSON body')
    }
    body = parsed as Record<string, unknown>
  } catch {
    return NextResponse.json(
      { error: 'Virheellinen JSON-runko.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const eventId = typeof body.id === 'string' ? body.id.trim() : ''
  if (!eventId) {
    return NextResponse.json(
      { error: 'Tapahtuman tunnus (id) puuttuu.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const contentCategory: ContentCategory | undefined =
    body.contentCategory === 'perhe-ja-harrastus' ||
    body.contentCategory === 'tuki-ja-mielenterveys'
      ? body.contentCategory
      : undefined

  try {
    const event = await moderateAdminEvent(eventId, {
      ...(typeof body.isActive === 'boolean' ? { isActive: body.isActive } : {}),
      ...(contentCategory ? { contentCategory } : {}),
      ...(typeof body.reason === 'string' ? { reason: body.reason } : {}),
    })
    return NextResponse.json(
      { ok: true, event },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('PATCH /api/akocoreproto-antigravity/tuki/events error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Tapahtuman moderointi epäonnistui.',
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
