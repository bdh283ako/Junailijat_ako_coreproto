import { NextRequest, NextResponse } from 'next/server'
import {
  cleanDemoFamiliesInSharedDb,
  seedDemoFamiliesInSharedDb,
} from '@/lib/akocoreproto-antigravity/demo-families-seed'
import { requireTukiApiAccess } from '@/lib/akocoreproto-antigravity/tuki-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const guard = await requireTukiApiAccess(request)
  if (!guard.ok) return guard.response

  try {
    const summary = await seedDemoFamiliesInSharedDb()
    return NextResponse.json(
      {
        ok: true,
        actor: guard.actor,
        ...summary,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('POST /api/akocoreproto-antigravity/tuki/seed-demo-families error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Demoperheiden alustus tietokantaan epäonnistui.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}

export async function DELETE(request: NextRequest) {
  const guard = await requireTukiApiAccess(request)
  if (!guard.ok) return guard.response

  try {
    const result = await cleanDemoFamiliesInSharedDb()
    return NextResponse.json(
      {
        ok: true,
        actor: guard.actor,
        ...result,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('DELETE /api/akocoreproto-antigravity/tuki/seed-demo-families error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Demoperheiden poisto tietokannasta epäonnistui.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
