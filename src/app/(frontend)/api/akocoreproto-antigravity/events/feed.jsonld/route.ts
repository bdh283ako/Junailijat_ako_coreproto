import { NextRequest, NextResponse } from 'next/server'
import { guardApiRoute } from '@/lib/akocoreproto-antigravity/routeGuard'
import { toEventPulseJsonLd } from '@/lib/akocoreproto-antigravity/jsonLdSerializer'
import {
  queryAgEvents,
  type QueryAgEventsFilters,
} from '@/lib/akocoreproto-antigravity/db/repository'
import type { ContentCategory, FeedSourceId } from '@/lib/akocoreproto-antigravity/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DEFAULT_JSONLD_LIMIT = 200

function parseBooleanParam(raw: string | null): boolean | undefined {
  if (raw === null) return undefined
  const value = raw.trim().toLowerCase()
  if (value === 'true' || value === '1') return true
  if (value === 'false' || value === '0') return false
  return undefined
}

function parseSourceParam(raw: string | null): FeedSourceId | undefined {
  if (!raw) return undefined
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
  return undefined
}

function parseCategoryParam(raw: string | null): ContentCategory | undefined {
  if (!raw) return undefined
  const value = raw.trim().toLowerCase()
  if (value === 'perhe-ja-harrastus' || value === 'tuki-ja-mielenterveys') {
    return value
  }
  return undefined
}

function parseLimitParam(raw: string | null): number {
  if (!raw) return DEFAULT_JSONLD_LIMIT
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_JSONLD_LIMIT
}

export async function GET(request: NextRequest) {
  const denied = guardApiRoute(request, {
    requireBearer: false,
    allowFinlandWithoutBearer: true,
  })
  if (denied) return denied

  const { searchParams } = request.nextUrl

  const filters: QueryAgEventsFilters = {
    municipality:
      searchParams.get('municipality')?.trim() ||
      searchParams.get('city')?.trim() ||
      undefined,
    ageGroup: searchParams.get('ageGroup')?.trim() || undefined,
    isFree: parseBooleanParam(searchParams.get('isFree')),
    q: searchParams.get('q')?.trim() || undefined,
    source: parseSourceParam(searchParams.get('source')),
    category: parseCategoryParam(searchParams.get('category')),
    limit: parseLimitParam(searchParams.get('limit')),
  }

  try {
    const result = await queryAgEvents(filters)
    const feed = toEventPulseJsonLd(result.events)

    return new NextResponse(JSON.stringify(feed), {
      status: 200,
      headers: {
        'Content-Type': 'application/ld+json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    console.error('GET /api/akocoreproto-antigravity/events/feed.jsonld error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'JSON-LD-syötteen muodostaminen epäonnistui.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
