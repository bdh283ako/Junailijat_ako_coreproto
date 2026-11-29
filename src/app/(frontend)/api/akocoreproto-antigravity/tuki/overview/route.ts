import { NextResponse } from 'next/server'
import {
  getSystemHealthSnapshot,
  listAdminEventsForModeration,
  listAdminVenues,
  listFeedConfigs,
  listRecentSyncRuns,
} from '@/lib/akocoreproto-antigravity/db/adminRepository'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const [health, configs, recentRuns, venuesNeedingReview, eventsSample] =
      await Promise.all([
        getSystemHealthSnapshot(),
        listFeedConfigs(),
        listRecentSyncRuns(15),
        listAdminVenues('needs-review', 40),
        listAdminEventsForModeration({ includeInactive: true, limit: 30 }),
      ])

    return NextResponse.json(
      {
        health,
        configs,
        recentRuns,
        venuesNeedingReview,
        eventsSample,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('GET /api/akocoreproto-antigravity/tuki/overview error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Ylläpitokonsolin tilannekuvan lataus epäonnistui.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
