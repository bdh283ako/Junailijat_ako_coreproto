import { NextRequest, NextResponse } from 'next/server'
import {
  updateFeedConfig,
  type UpdateFeedConfigInput,
} from '@/lib/akocoreproto-antigravity/db/adminRepository'
import { requireTukiApiAccess } from '@/lib/akocoreproto-antigravity/tuki-auth'
import type { FeedSourceId } from '@/lib/akocoreproto-antigravity/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function parseSource(value: unknown): FeedSourceId | null {
  if (
    value === 'linked-events' ||
    value === 'lahella' ||
    value === 'seurakunnat' ||
    value === 'kauniainen-web' ||
    value === 'karo-eventpulse'
  ) {
    return value
  }
  return null
}

export async function PUT(request: NextRequest) {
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

  const source = parseSource(body.source)
  if (!source) {
    return NextResponse.json(
      { error: 'Virheellinen tai puuttuva syötteen tunnus (source).' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const patch: UpdateFeedConfigInput = {
    ...(typeof body.enabled === 'boolean' ? { enabled: body.enabled } : {}),
    ...(typeof body.timeoutMs === 'number' ? { timeoutMs: body.timeoutMs } : {}),
    ...(typeof body.pageSize === 'number' ? { pageSize: body.pageSize } : {}),
    ...(typeof body.maxPages === 'number' ? { maxPages: body.maxPages } : {}),
    ...(typeof body.includeGeneralFallback === 'boolean'
      ? { includeGeneralFallback: body.includeGeneralFallback }
      : {}),
    ...(typeof body.physicalPlacesOnly === 'boolean'
      ? { physicalPlacesOnly: body.physicalPlacesOnly }
      : {}),
    ...(typeof body.genaiEnabled === 'boolean'
      ? { genaiEnabled: body.genaiEnabled }
      : {}),
    ...(Array.isArray(body.extraExcludeKeywords)
      ? {
          extraExcludeKeywords: body.extraExcludeKeywords.filter(
            (v): v is string => typeof v === 'string',
          ),
        }
      : {}),
    ...(body.notes === null || typeof body.notes === 'string'
      ? { notes: body.notes }
      : {}),
  }

  try {
    const config = await updateFeedConfig(source, patch)
    return NextResponse.json(
      { ok: true, config },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('PUT /api/akocoreproto-antigravity/tuki/config error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Syöteasetusten tallennus epäonnistui.',
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
