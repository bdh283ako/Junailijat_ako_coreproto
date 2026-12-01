import { timingSafeEqual } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import {
  syncAllFeeds,
  syncFeedSource,
} from '@/lib/akocoreproto-antigravity/db/repository'
import { resolveRegionFromHost } from '@/lib/akocoreproto-antigravity/regions'
import { checkTukiAccess } from '@/lib/akocoreproto-antigravity/tuki-auth'
import type { FeedSourceId } from '@/lib/akocoreproto-antigravity/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

function safeEqualSecret(candidate: string, expected: string): boolean {
  const a = Buffer.from(candidate, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

function hasValidSyncSecret(request: NextRequest): boolean {
  const configuredSecret =
    process.env.FEEDS_SYNC_SECRET?.trim() || process.env.CRON_SECRET?.trim()
  if (!configuredSecret) {
    return false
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

async function authorizeSyncRequest(
  request: NextRequest,
): Promise<{ ok: true } | { ok: false; status: 401 | 403; error: string }> {
  // 1. Machine-to-machine secret (Vercel Cron / CI scripts)
  if (hasValidSyncSecret(request)) {
    return { ok: true }
  }

  // 2. Interactive Support Group session (Google OAuth allowlist/DB or Payload Admin;
  //    strictly fail-closed in production & Vercel Preview).
  const tukiAccess = await checkTukiAccess(request.headers)
  if (tukiAccess.allowed) {
    return { ok: true }
  }

  return tukiAccess.reason === 'forbidden'
    ? {
        ok: false,
        status: 403,
        error: 'Forbidden: synkronointi on sallittu vain tukiryhmälle tai CRON_SECRET-avaimella.',
      }
    : {
        ok: false,
        status: 401,
        error: 'Unauthorized: kirjaudu tukiryhmän tunnuksilla tai lähetä kelvollinen sync-avain.',
      }
}

function parseSourceParam(raw: string | null): FeedSourceId | null {
  if (!raw) return null
  const value = raw.trim().toLowerCase()
  if (
    value === 'linked-events' ||
    value === 'lahella' ||
    value === 'kauniainen-web' ||
    value === 'seurakunnat' ||
    value === 'karo-eventpulse'
  ) {
    return value
  }
  return null
}

export async function POST(request: NextRequest) {
  const authResult = await authorizeSyncRequest(request)
  if (!authResult.ok) {
    return NextResponse.json(
      { error: authResult.error },
      { status: authResult.status, headers: { 'Cache-Control': 'no-store' } },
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

    const region = resolveRegionFromHost(
      request.headers.get('x-forwarded-host') ?? request.headers.get('host'),
      request.nextUrl.searchParams.get('region'),
    )
    const result = await syncAllFeeds(
      region === 'kajaani'
        ? {
            sources: ['lahella', 'seurakunnat'],
            seurakunnat: { region: 'kajaani' },
          }
        : undefined,
    )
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
