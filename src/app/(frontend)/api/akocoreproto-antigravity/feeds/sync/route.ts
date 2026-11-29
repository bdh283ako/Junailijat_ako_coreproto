import { timingSafeEqual } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import {
  syncAllFeeds,
  syncFeedSource,
} from '@/lib/akocoreproto-antigravity/db/repository'
import type { FeedSourceId } from '@/lib/akocoreproto-antigravity/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function safeEqualSecret(candidate: string, expected: string): boolean {
  const a = Buffer.from(candidate, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

function isAuthorized(request: NextRequest): boolean {
  if (process.env.NODE_ENV !== 'production') {
    return true
  }

  const configuredSecret =
    process.env.FEEDS_SYNC_SECRET?.trim() || process.env.CRON_SECRET?.trim()
  if (!configuredSecret) {
    return true
  }

  const authHeader = request.headers.get('authorization')?.trim() ?? ''
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : ''
  const headerToken = request.headers.get('x-sync-secret')?.trim() ?? ''
  const provided = bearerToken || headerToken

  if (!provided) return false
  return safeEqualSecret(provided, configuredSecret)
}

function parseSourceParam(raw: string | null): FeedSourceId | null {
  if (!raw) return null
  const value = raw.trim().toLowerCase()
  if (
    value === 'linked-events' ||
    value === 'lahella' ||
    value === 'kauniainen-web' ||
    value === 'seurakunnat'
  ) {
    return value
  }
  return null
}

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json(
      { error: 'Unauthorized: invalid or missing sync secret.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const sourceParam = request.nextUrl.searchParams.get('source')
  const parsedSource = parseSourceParam(sourceParam)
  if (sourceParam && !parsedSource) {
    return NextResponse.json(
      {
        error: `Invalid source '${sourceParam}'. Supported values: linked-events, lahella, seurakunnat.`,
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    if (parsedSource) {
      const run = await syncFeedSource(parsedSource)
      return NextResponse.json(
        {
          ok: run.status !== 'error',
          mode: 'single',
          run,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const result = await syncAllFeeds()
    return NextResponse.json(
      {
        ok: !result.hasErrors,
        mode: 'all',
        ...result,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('POST /api/akocoreproto-antigravity/feeds/sync error:', error)
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Feed sync failed.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
