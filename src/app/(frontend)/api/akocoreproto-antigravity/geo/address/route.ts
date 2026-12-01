import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/current-user'
import { guardApiRoute } from '@/lib/akocoreproto-antigravity/routeGuard'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DIGITRANSIT_AUTOCOMPLETE_URL = 'https://api.digitransit.fi/geocoding/v1/autocomplete'
const DIGITRANSIT_REVERSE_URL = 'https://api.digitransit.fi/geocoding/v1/reverse'
const TIMEOUT_MS = 8_000

interface PeliasFeature {
  geometry?: {
    coordinates?: [number, number]
  }
  properties?: {
    label?: string
    name?: string
    street?: string
    housenumber?: string
    postalcode?: string
    localadmin?: string
    locality?: string
    layer?: string
  }
}

interface PeliasResponse {
  features?: PeliasFeature[]
}

export interface AddressSuggestion {
  label: string
  streetAddress: string | null
  postalCode: string | null
  municipality: string | null
  lat: number
  lon: number
}

function mapFeature(feature: PeliasFeature): AddressSuggestion | null {
  const coords = feature.geometry?.coordinates
  if (!Array.isArray(coords) || coords.length < 2) return null
  const lon = Number(coords[0])
  const lat = Number(coords[1])
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null

  const props = feature.properties ?? {}
  const streetPart = props.street
    ? [props.street, props.housenumber].filter(Boolean).join(' ')
    : props.name || null
  const municipality = props.localadmin || props.locality || null
  const postalCode = props.postalcode || null
  const label =
    props.label ||
    [streetPart, postalCode, municipality].filter(Boolean).join(', ') ||
    `${lat.toFixed(5)}, ${lon.toFixed(5)}`

  return {
    label,
    streetAddress: streetPart,
    postalCode,
    municipality,
    lat,
    lon,
  }
}

async function fetchDigitransit(url: URL, apiKey: string): Promise<PeliasFeature[]> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'digitransit-subscription-key': apiKey,
      },
      cache: 'no-store',
      signal: controller.signal,
    })
    if (!res.ok) {
      throw new Error(`Digitransit HTTP ${res.status}`)
    }
    const json = (await res.json()) as PeliasResponse
    return Array.isArray(json.features) ? json.features : []
  } finally {
    clearTimeout(timeout)
  }
}

export async function GET(request: NextRequest) {
  const denied = guardApiRoute(request, {
    requireBearer: false,
    allowFinlandWithoutBearer: true,
  })
  if (denied) return denied

  const viewer = await getCurrentUser()
  if (!viewer) {
    return NextResponse.json(
      { error: 'Kirjautuminen vaaditaan.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const apiKey = process.env.DIGITRANSIT_API_KEY?.trim() || ''
  const q = request.nextUrl.searchParams.get('q')?.trim() || ''
  const latParam = request.nextUrl.searchParams.get('lat')
  const lonParam = request.nextUrl.searchParams.get('lon')

  if (!apiKey) {
    return NextResponse.json(
      {
        ok: true,
        configured: false,
        suggestions: [],
        address: null,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    // Mode 1: Reverse geocoding (lat + lon -> street address)
    if (latParam !== null && lonParam !== null) {
      const lat = Number(latParam)
      const lon = Number(lonParam)
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return NextResponse.json(
          { error: 'Virheelliset koordinaatit.' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } },
        )
      }

      const url = new URL(DIGITRANSIT_REVERSE_URL)
      url.searchParams.set('point.lat', String(lat))
      url.searchParams.set('point.lon', String(lon))
      url.searchParams.set('size', '1')
      url.searchParams.set('layers', 'address,street')
      url.searchParams.set('boundary.country', 'FI')

      const features = await fetchDigitransit(url, apiKey)
      const address = features.length > 0 ? mapFeature(features[0]) : null

      return NextResponse.json(
        {
          ok: true,
          configured: true,
          address,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    // Mode 2: Forward address autocomplete (q -> suggestions in PKS)
    if (q.length < 2) {
      return NextResponse.json(
        {
          ok: true,
          configured: true,
          suggestions: [],
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const url = new URL(DIGITRANSIT_AUTOCOMPLETE_URL)
    url.searchParams.set('text', q.slice(0, 120))
    url.searchParams.set('size', '6')
    url.searchParams.set('layers', 'address,street')
    url.searchParams.set('boundary.country', 'FI')
    url.searchParams.set('boundary.rect.min_lat', '59.95')
    url.searchParams.set('boundary.rect.max_lat', '60.42')
    url.searchParams.set('boundary.rect.min_lon', '24.45')
    url.searchParams.set('boundary.rect.max_lon', '25.28')

    const features = await fetchDigitransit(url, apiKey)
    const suggestions = features
      .map(mapFeature)
      .filter((item): item is AddressSuggestion => item !== null)

    return NextResponse.json(
      {
        ok: true,
        configured: true,
        suggestions,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('GET /api/akocoreproto-antigravity/geo/address error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Osoitehaku Digitransitista epäonnistui.',
      },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
