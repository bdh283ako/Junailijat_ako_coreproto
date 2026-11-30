import { NextRequest, NextResponse } from 'next/server'
import {
  getSystemHealthSnapshot,
  listAdminEventsForModeration,
  listAdminVenues,
  listFeedConfigs,
  listRecentSyncRuns,
  listSupportUsers,
} from '@/lib/akocoreproto-antigravity/db/adminRepository'
import {
  getConfiguredEnvAllowlist,
  requireTukiApiAccess,
} from '@/lib/akocoreproto-antigravity/tuki-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const guard = await requireTukiApiAccess(request)
  if (!guard.ok) return guard.response

  try {
    const [
      health,
      configs,
      recentRuns,
      venuesNeedingReview,
      eventsSample,
      supportUsers,
    ] = await Promise.all([
      getSystemHealthSnapshot(),
      listFeedConfigs(),
      listRecentSyncRuns(15),
      listAdminVenues('needs-review', 40),
      listAdminEventsForModeration({ includeInactive: true, limit: 30 }),
      listSupportUsers(),
    ])
    const envAllowlist = getConfiguredEnvAllowlist()

    return NextResponse.json(
      {
        currentActor: guard.actor,
        envAllowlist: {
          emailCount: envAllowlist.emails.length,
          domains: envAllowlist.domains,
        },
        supportUsers,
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
