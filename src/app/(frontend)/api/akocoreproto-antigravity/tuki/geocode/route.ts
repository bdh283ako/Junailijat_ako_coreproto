import { NextRequest, NextResponse } from 'next/server'
import {
  formatGeocodeLogAsCsv,
  geocodeFallbackVenuesInDb,
  isDigitransitConfigured,
  listGeocodeLog,
} from '@/lib/akocoreproto-antigravity/geo/geocoder'
import { requireTukiApiAccess } from '@/lib/akocoreproto-antigravity/tuki-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: NextRequest) {
  const guard = await requireTukiApiAccess(request)
  if (!guard.ok) return guard.response

  try {
    const format = request.nextUrl.searchParams.get('format')?.trim().toLowerCase()
    const limitParam = Number.parseInt(
      request.nextUrl.searchParams.get('limit') || (format ? '500' : '80'),
      10,
    )
    const limit = Number.isFinite(limitParam) ? limitParam : 80
    const log = await listGeocodeLog(limit)
    const dateStamp = new Date().toISOString().slice(0, 10)

    if (format === 'csv') {
      const csv = formatGeocodeLogAsCsv(log)
      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="ag-geocode-log-${dateStamp}.csv"`,
          'Cache-Control': 'no-store',
        },
      })
    }

    if (format === 'json') {
      const body = JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          provider: 'digitransit',
          configured: isDigitransitConfigured(),
          count: log.length,
          log,
        },
        null,
        2,
      )
      return new NextResponse(body, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="ag-geocode-log-${dateStamp}.json"`,
          'Cache-Control': 'no-store',
        },
      })
    }

    return NextResponse.json(
      {
        ok: true,
        provider: 'digitransit',
        configured: isDigitransitConfigured(),
        count: log.length,
        log,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('GET /api/akocoreproto-antigravity/tuki/geocode error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Geokoodauslokin lukeminen epäonnistui.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}

export async function POST(request: NextRequest) {
  const guard = await requireTukiApiAccess(request)
  if (!guard.ok) return guard.response

  try {
    let limit = 25
    let includeUnverified = true
    try {
      const body = (await request.json()) as {
        limit?: unknown
        includeUnverified?: unknown
      }
      if (typeof body?.limit === 'number' && Number.isFinite(body.limit)) {
        limit = body.limit
      }
      if (typeof body?.includeUnverified === 'boolean') {
        includeUnverified = body.includeUnverified
      }
    } catch {
      // Optional JSON body
    }

    const summary = await geocodeFallbackVenuesInDb({
      limit,
      includeUnverified,
    })

    if (!summary.configured) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'DIGITRANSIT_API_KEY puuttuu ympäristömuuttujista. Lisää Digitransit-avain Verceliin tai .env.local-tiedostoon.',
          summary,
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    return NextResponse.json(
      {
        ok: true,
        actor: guard.actor,
        summary,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('POST /api/akocoreproto-antigravity/tuki/geocode error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Digitransit-geokoodaus epäonnistui.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
