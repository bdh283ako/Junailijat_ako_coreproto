import { NextRequest, NextResponse } from 'next/server'
import { runAdminTroubleshootingAssistant } from '@/lib/akocoreproto-antigravity/admin-assistant'
import {
  getSystemHealthSnapshot,
  listAdminVenues,
  listFeedConfigs,
  listRecentSyncRuns,
} from '@/lib/akocoreproto-antigravity/db/adminRepository'
import { requireTukiApiAccess } from '@/lib/akocoreproto-antigravity/tuki-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(request: NextRequest) {
  const guard = await requireTukiApiAccess(request)
  if (!guard.ok) return guard.response

  let question = ''
  try {
    const parsed = (await request.json()) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const q = (parsed as Record<string, unknown>).question
      if (typeof q === 'string') question = q.trim()
    }
  } catch {
    return NextResponse.json(
      { error: 'Virheellinen JSON-runko.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  if (!question || question.length < 3) {
    return NextResponse.json(
      { error: 'Kirjoita kysymys tai valitse valmis pikakysymys.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    const [health, configs, recentRuns, venuesNeedingReview] = await Promise.all([
      getSystemHealthSnapshot(),
      listFeedConfigs(),
      listRecentSyncRuns(12),
      listAdminVenues('needs-review', 15),
    ])

    const result = await runAdminTroubleshootingAssistant({
      question: question.slice(0, 1000),
      health,
      configs,
      recentRuns,
      venuesNeedingReview,
    })

    return NextResponse.json(
      { ok: true, ...result },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('POST /api/akocoreproto-antigravity/tuki/diagnose error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Vianselvitysapurin ajo epäonnistui.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
