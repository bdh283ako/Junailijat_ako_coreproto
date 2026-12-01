import { NextRequest, NextResponse } from 'next/server'
import { guardApiRoute } from '@/lib/akocoreproto-antigravity/routeGuard'
import {
  getAppRegionConfig,
  resolveRegionFromHost,
} from '@/lib/akocoreproto-antigravity/regions'
import {
  queryAgEvents,
  type QueryAgEventsFilters,
} from '@/lib/akocoreproto-antigravity/db/repository'
import type { ContentCategory, FeedSourceId } from '@/lib/akocoreproto-antigravity/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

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

function parseLimitParam(raw: string | null): number | undefined {
  if (!raw) return undefined
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined
}

export async function GET(request: NextRequest) {
  const denied = guardApiRoute(request, {
    requireBearer: false,
    allowFinlandWithoutBearer: true,
  })
  if (denied) return denied

  const { searchParams } = request.nextUrl
  const region = resolveRegionFromHost(
    request.headers.get('x-forwarded-host') ?? request.headers.get('host'),
    searchParams.get('region'),
  )
  const regionConfig = getAppRegionConfig(region)

  const filters: QueryAgEventsFilters = {
    region,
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

    return NextResponse.json(
      {
        region: {
          id: regionConfig.id,
          label: regionConfig.label,
          brandDomain: regionConfig.brandDomain,
          allowedSources: regionConfig.allowedSources,
          defaultCenter: regionConfig.defaultCenter,
        },
        events: result.events,
        total: result.total,
        filters: {
          region,
          municipality: filters.municipality ?? null,
          ageGroup: filters.ageGroup ?? null,
          isFree: filters.isFree ?? null,
          q: filters.q ?? null,
          source: filters.source ?? null,
          category: filters.category ?? null,
          limit: filters.limit ?? 100,
        },
        countsBySource: result.countsBySource,
        countsByCategory: result.countsByCategory,
        countsByMunicipality: result.countsByMunicipality,
        syncMeta: {
          lastSyncedAt: result.lastSyncedAt,
          latestRuns: result.latestSyncRuns,
        },
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('GET /api/akocoreproto-antigravity/events error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Tapahtumien haku tietokannasta epäonnistui.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
