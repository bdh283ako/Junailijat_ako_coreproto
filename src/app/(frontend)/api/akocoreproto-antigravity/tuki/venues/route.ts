import { NextRequest, NextResponse } from 'next/server'
import {
  listAdminVenues,
  updateAdminVenue,
  type UpdateAdminVenueInput,
} from '@/lib/akocoreproto-antigravity/db/adminRepository'
import { requireTukiApiAccess } from '@/lib/akocoreproto-antigravity/tuki-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const guard = await requireTukiApiAccess(request)
  if (!guard.ok) return guard.response

  const rawFilter = request.nextUrl.searchParams.get('filter')?.trim()
  const filter =
    rawFilter === 'all' || rawFilter === 'verified' || rawFilter === 'outside-pks'
      ? rawFilter
      : 'needs-review'
  const parsedLimit = Number.parseInt(
    request.nextUrl.searchParams.get('limit') || '60',
    10,
  )
  const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 60

  try {
    const venues = await listAdminVenues(filter, limit)
    return NextResponse.json(
      { venues, total: venues.length, filter },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('GET /api/akocoreproto-antigravity/tuki/venues error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Paikkojen haku epäonnistui.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}

export async function PATCH(request: NextRequest) {
  const guard = await requireTukiApiAccess(request)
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

  const venueId = Number(body.id)
  if (!Number.isSafeInteger(venueId) || venueId <= 0) {
    return NextResponse.json(
      { error: 'Virheellinen paikan tunnus (id).' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const parseOptionalCoord = (v: unknown): number | null | undefined => {
    if (v === undefined) return undefined
    if (v === null || v === '') return null
    const num = typeof v === 'number' ? v : Number(String(v).replace(',', '.'))
    return Number.isFinite(num) ? num : Number.NaN
  }

  const lat = parseOptionalCoord(body.lat)
  const lon = parseOptionalCoord(body.lon)
  if (Number.isNaN(lat) || Number.isNaN(lon)) {
    return NextResponse.json(
      { error: 'Koordinaattien tulee olla kelvollisia desimaalilukuja.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const patch: UpdateAdminVenueInput = {
    ...(typeof body.name === 'string' ? { name: body.name } : {}),
    ...(body.streetAddress === null || typeof body.streetAddress === 'string'
      ? { streetAddress: body.streetAddress }
      : {}),
    ...(body.postalCode === null || typeof body.postalCode === 'string'
      ? { postalCode: body.postalCode }
      : {}),
    ...(body.municipality === null || typeof body.municipality === 'string'
      ? { municipality: body.municipality }
      : {}),
    ...(body.district === null || typeof body.district === 'string'
      ? { district: body.district }
      : {}),
    ...(lat !== undefined ? { lat } : {}),
    ...(lon !== undefined ? { lon } : {}),
    ...(typeof body.verifiedManually === 'boolean'
      ? { verifiedManually: body.verifiedManually }
      : {}),
  }

  try {
    const venue = await updateAdminVenue(venueId, patch)
    return NextResponse.json(
      { ok: true, venue },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('PATCH /api/akocoreproto-antigravity/tuki/venues error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Paikan tallennus epäonnistui.',
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
