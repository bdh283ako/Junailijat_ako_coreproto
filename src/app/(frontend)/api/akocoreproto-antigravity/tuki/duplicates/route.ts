import { NextRequest, NextResponse } from 'next/server'
import {
  listDuplicateGroupsFromDb,
  runEventDeduplication,
} from '@/lib/akocoreproto-antigravity/deduplication'
import { requireTukiApiAccess } from '@/lib/akocoreproto-antigravity/tuki-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: NextRequest) {
  const guard = await requireTukiApiAccess(request)
  if (!guard.ok) return guard.response

  try {
    const data = await listDuplicateGroupsFromDb()
    return NextResponse.json(data, {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    console.error('GET /api/akocoreproto-antigravity/tuki/duplicates error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Duplikaattilistan haku epäonnistui.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}

export async function POST(request: NextRequest) {
  const guard = await requireTukiApiAccess(request)
  if (!guard.ok) return guard.response

  let useGemini = false
  try {
    const body = (await request.json()) as { useGemini?: boolean } | null
    useGemini = body?.useGemini === true
  } catch {
    useGemini = request.nextUrl.searchParams.get('useGemini') === 'true'
  }

  try {
    const runSummary = await runEventDeduplication({ useGemini })
    const list = await listDuplicateGroupsFromDb()
    return NextResponse.json(
      {
        ok: true,
        runSummary,
        ...list,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('POST /api/akocoreproto-antigravity/tuki/duplicates error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Duplikaattipäättelyn ajo epäonnistui.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
