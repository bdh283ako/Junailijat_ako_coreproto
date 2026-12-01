import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/current-user'
import { guardApiRoute } from '@/lib/akocoreproto-antigravity/routeGuard'
import {
  listEnrichedParishes,
  listUserFavoriteOrganizers,
  setUserFavoriteOrganizer,
} from '@/lib/akocoreproto-antigravity/favorite-organizers-db'
import {
  inferOrganizerKind,
  normalizeOrganizerKey,
  type OrganizerKind,
} from '@/lib/akocoreproto-antigravity/organizers-directory'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function parseOptionalNumber(raw: string | null): number | null {
  if (!raw) return null
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
}

export async function GET(request: NextRequest) {
  const denied = guardApiRoute(request, {
    requireBearer: false,
    allowFinlandWithoutBearer: true,
  })
  if (denied) return denied

  const { searchParams } = new URL(request.url)
  const lat = parseOptionalNumber(searchParams.get('lat'))
  const lon = parseOptionalNumber(searchParams.get('lon'))
  const maxDistanceKm = parseOptionalNumber(searchParams.get('maxDistanceKm'))

  const viewer = await getCurrentUser()
  const favorites = viewer ? await listUserFavoriteOrganizers(String(viewer.id)) : []
  const favoriteKeys = favorites.map((item) => item.organizerKey)

  const { nearbyParishes, allParishes } = await listEnrichedParishes({
    lat,
    lon,
    maxDistanceKm,
    favoriteKeys: new Set(favoriteKeys),
  })

  return NextResponse.json(
    {
      ok: true,
      authenticated: Boolean(viewer),
      favorites,
      favoriteKeys,
      nearbyParishes,
      allParishes,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

export async function POST(request: NextRequest) {
  const denied = guardApiRoute(request, {
    requireBearer: false,
    allowFinlandWithoutBearer: true,
  })
  if (denied) return denied

  const viewer = await getCurrentUser()
  if (!viewer) {
    return NextResponse.json(
      { ok: false, error: 'Kirjaudu sisään merkitäksesi suosikkijärjestäjiä.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  let body: {
    organizerKey?: unknown
    organizerName?: unknown
    organizerKind?: unknown
    municipality?: unknown
    favorite?: unknown
  }

  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Virheellinen pyynnön runko.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const organizerName =
    typeof body.organizerName === 'string' ? body.organizerName.trim().slice(0, 140) : ''
  if (!organizerName) {
    return NextResponse.json(
      { ok: false, error: 'Järjestäjän nimi puuttuu.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const organizerKind: OrganizerKind =
    body.organizerKind === 'seurakunta' || body.organizerKind === 'organizer'
      ? body.organizerKind
      : inferOrganizerKind(null, organizerName)

  const organizerKey =
    typeof body.organizerKey === 'string' && body.organizerKey.trim()
      ? body.organizerKey.trim().slice(0, 120)
      : normalizeOrganizerKey(organizerName, organizerKind)

  const municipality =
    typeof body.municipality === 'string' && body.municipality.trim()
      ? body.municipality.trim().slice(0, 60)
      : null

  const favorite = typeof body.favorite === 'boolean' ? body.favorite : true

  try {
    const favorites = await setUserFavoriteOrganizer({
      userId: String(viewer.id),
      organizerKey,
      organizerName,
      organizerKind,
      municipality,
      favorite,
    })

    return NextResponse.json(
      {
        ok: true,
        favorites,
        favoriteKeys: favorites.map((item) => item.organizerKey),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('[favorite-organizers] POST failed:', error)
    return NextResponse.json(
      { ok: false, error: 'Suosikkijärjestäjän tallennus epäonnistui.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
