import { NextRequest, NextResponse } from 'next/server'
import {
  deleteSupportUser,
  listSupportUsers,
  updateSupportUserById,
  upsertSupportUser,
  type SupportUserRole,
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
    const users = await listSupportUsers()
    const envAllowlist = getConfiguredEnvAllowlist()
    return NextResponse.json(
      {
        users,
        currentActor: guard.actor,
        envAllowlist: {
          emailCount: envAllowlist.emails.length,
          domains: envAllowlist.domains,
        },
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('GET /api/akocoreproto-antigravity/tuki/users error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Tukiryhmän käyttäjien haku epäonnistui.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}

export async function POST(request: NextRequest) {
  const guard = await requireTukiApiAccess(request, { requireAdmin: true })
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

  const email = typeof body.email === 'string' ? body.email.trim() : ''
  const role: SupportUserRole = body.role === 'admin' ? 'admin' : 'tuki'
  const displayName =
    typeof body.displayName === 'string' ? body.displayName.trim() : null
  const notes = typeof body.notes === 'string' ? body.notes.trim() : null

  try {
    const user = await upsertSupportUser({
      email,
      displayName,
      role,
      isActive: body.isActive !== false,
      addedBy: guard.actor.email,
      notes,
    })
    return NextResponse.json(
      { ok: true, user },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('POST /api/akocoreproto-antigravity/tuki/users error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Tukihenkilön lisäys epäonnistui.',
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}

export async function PATCH(request: NextRequest) {
  const guard = await requireTukiApiAccess(request, { requireAdmin: true })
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

  const id = Number(body.id)
  if (!Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json(
      { error: 'Virheellinen käyttäjätunnus (id).' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const role: SupportUserRole | undefined =
    body.role === 'admin' || body.role === 'tuki' ? body.role : undefined

  try {
    const user = await updateSupportUserById(id, {
      ...(body.displayName === null || typeof body.displayName === 'string'
        ? { displayName: body.displayName }
        : {}),
      ...(role ? { role } : {}),
      ...(typeof body.isActive === 'boolean' ? { isActive: body.isActive } : {}),
      ...(body.notes === null || typeof body.notes === 'string'
        ? { notes: body.notes }
        : {}),
    })
    return NextResponse.json(
      { ok: true, user },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('PATCH /api/akocoreproto-antigravity/tuki/users error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Tukihenkilön päivitys epäonnistui.',
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}

export async function DELETE(request: NextRequest) {
  const guard = await requireTukiApiAccess(request, { requireAdmin: true })
  if (!guard.ok) return guard.response

  const idParam = request.nextUrl.searchParams.get('id')
  const id = Number(idParam)
  if (!Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json(
      { error: 'Virheellinen käyttäjätunnus (id).' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    await deleteSupportUser(id)
    return NextResponse.json(
      { ok: true, deletedId: id },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('DELETE /api/akocoreproto-antigravity/tuki/users error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Tukihenkilön poisto epäonnistui.',
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
