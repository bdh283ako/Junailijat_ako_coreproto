'use client'

import React, { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Download,
  FileJson,
  RefreshCw,
  XCircle,
} from 'lucide-react'

interface GeocodeLogRow {
  id: number
  venueId: number
  venueName: string
  inputAddress: string | null
  postalCode: string | null
  municipality: string | null
  provider: 'digitransit'
  matchedTier: 'exact-address' | 'cleaned-number' | 'street-only' | 'venue-name' | null
  queryUsed: string | null
  status: 'resolved' | 'rejected-outside-pks' | 'not-found' | 'skipped' | 'error'
  prevConfidence: string
  newConfidence: string
  lat: number | null
  lon: number | null
  matchedLabel: string | null
  reason: string | null
  createdAt: string
}

interface GeocodeGetResponse {
  ok?: boolean
  configured?: boolean
  count?: number
  log?: GeocodeLogRow[]
  error?: string
}

interface GeocodePostResponse {
  ok?: boolean
  error?: string
  summary?: {
    configured: boolean
    processed: number
    resolved: number
    resolvedByTier: Record<string, number>
    rejectedOutsidePks: number
    notFound: number
    skipped: number
    errors: number
  }
}

const TIER_LABELS: Record<string, string> = {
  'exact-address': 'Tarkka osoite',
  'cleaned-number': 'Siivottu nro',
  'street-only': 'Kadunnimi (ilman nroa)',
  'venue-name': 'Paikannimi',
}

function formatFiTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('fi-FI', {
    timeZone: 'Europe/Helsinki',
    day: 'numeric',
    month: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export interface TukiGeocodePanelProps {
  refreshToken: number
  onGeocoded?: () => void
}

export default function TukiGeocodePanel({
  refreshToken,
  onGeocoded,
}: TukiGeocodePanelProps) {
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [log, setLog] = useState<GeocodeLogRow[]>([])
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [showLog, setShowLog] = useState(true)
  const [statusMessage, setStatusMessage] = useState<{
    kind: 'success' | 'error'
    text: string
  } | null>(null)

  const loadLog = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/akocoreproto-antigravity/tuki/geocode?limit=60', {
        cache: 'no-store',
      })
      const json = (await res.json()) as GeocodeGetResponse
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`)
      }
      setConfigured(Boolean(json.configured))
      setLog(Array.isArray(json.log) ? json.log : [])
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text:
          err instanceof Error
            ? `Geokoodauslokin lataus epäonnistui: ${err.message}`
            : 'Geokoodauslokin lataus epäonnistui.',
      })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadLog()
  }, [loadLog, refreshToken])

  const handleRunGeocode = async () => {
    setRunning(true)
    setStatusMessage(null)
    try {
      const res = await fetch('/api/akocoreproto-antigravity/tuki/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: 35, includeUnverified: true }),
        cache: 'no-store',
      })
      const json = (await res.json()) as GeocodePostResponse
      if (!res.ok || !json.summary) {
        throw new Error(json.error || `HTTP ${res.status}`)
      }
      const s = json.summary
      setStatusMessage({
        kind: 'success',
        text: `Digitransit käsitteli ${s.processed} paikkaa: ${s.resolved} ratkaistu kartalle (tarkka ${s.resolvedByTier['exact-address'] ?? 0}, siivottu ${s.resolvedByTier['cleaned-number'] ?? 0}, kadunnimi ${s.resolvedByTier['street-only'] ?? 0}, paikannimi ${s.resolvedByTier['venue-name'] ?? 0}), ${s.rejectedOutsidePks} PKS:n ulkopuolella, ${s.notFound} ei osumaa.`,
      })
      await loadLog()
      onGeocoded?.()
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Digitransit-geokoodaus epäonnistui.',
      })
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="rounded-2xl border border-[#7E7A70]/50 bg-white p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-bold text-[#2E211B]">
              Digitransit-osoitegeokoodaus &amp; lokin vienti
            </h2>
            {configured !== null && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                  configured
                    ? 'border-emerald-300 bg-emerald-100 text-emerald-900'
                    : 'border-amber-300 bg-amber-100 text-amber-900'
                }`}
              >
                {configured ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
                    DIGITRANSIT_API_KEY käytössä
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5" strokeWidth={2} />
                    DIGITRANSIT_API_KEY puuttuu
                  </>
                )}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-[#574941]">
            Deterministinen porrastus vain Digitransit Pelias -rajapinnalla: 1) tarkka
            osoite → 2) siivottu katunumero (ilman rappua/kerrosta) → 3) kadunnimi
            ilman katunumeroa → 4) paikannimi. PKS:n ulkopuoliset postinumerot
            (esim. 10600, 05200, 34870) hylätään automaattisesti.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRunGeocode()}
            disabled={running || configured === false}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#2F5D50] px-4 py-2 text-xs sm:text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {running ? (
              <RefreshCw className="h-4 w-4 animate-spin" strokeWidth={2} />
            ) : (
              <Compass className="h-4 w-4" strokeWidth={2} />
            )}
            {running ? 'Geokoodataan Digitransitilla…' : 'Geokoodaa paikat (Digitransit)'}
          </button>

          <a
            href="/api/akocoreproto-antigravity/tuki/geocode?format=csv&limit=500"
            download
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#7E7A70]/70 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#2E211B] transition hover:bg-[#F7F6F3]"
          >
            <Download className="h-4 w-4 text-[#574941]" strokeWidth={2} />
            Vie loki (CSV)
          </a>

          <a
            href="/api/akocoreproto-antigravity/tuki/geocode?format=json&limit=500"
            download
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#7E7A70]/70 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#2E211B] transition hover:bg-[#F7F6F3]"
          >
            <FileJson className="h-4 w-4 text-[#574941]" strokeWidth={2} />
            Vie loki (JSON)
          </a>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            statusMessage.kind === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-rose-300 bg-rose-50 text-rose-900'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      <div className="border-t border-[#7E7A70]/25 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-[#574941]">
            Viimeisimmät geokoodauslokimerkinnät ({log.length})
          </span>
          <button
            type="button"
            onClick={() => setShowLog((v) => !v)}
            className="text-xs font-semibold text-[#9E4B16] underline hover:text-[#7c3910]"
          >
            {showLog ? 'Piilota loki' : 'Näytä loki'}
          </button>
        </div>

        {showLog && (
          <div className="mt-2.5">
            {loading ? (
              <p className="text-xs text-[#574941]">Ladataan geokoodauslokia…</p>
            ) : log.length === 0 ? (
              <p className="rounded-xl border border-[#7E7A70]/30 bg-[#F7F6F3] px-3 py-2.5 text-xs text-[#574941]">
                Ei vielä geokoodauslokimerkintöjä. Aja geokoodaus yllä olevalla painikkeella.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[#7E7A70]/40">
                <table className="min-w-full divide-y divide-[#7E7A70]/30 text-left text-xs">
                  <thead className="bg-[#F0EEE9] text-[11px] font-bold uppercase tracking-wide text-[#574941]">
                    <tr>
                      <th className="px-3 py-2">Aika</th>
                      <th className="px-3 py-2">Paikka &amp; syöteosoite</th>
                      <th className="px-3 py-2">Tila &amp; taso</th>
                      <th className="px-3 py-2">Digitransit-haku &amp; tulos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#7E7A70]/20 bg-white">
                    {log.slice(0, 25).map((row) => (
                      <tr key={row.id} className="align-top hover:bg-[#F7F6F3]/60">
                        <td className="px-3 py-2 whitespace-nowrap text-[#574941]">
                          {formatFiTime(row.createdAt)}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-[#2E211B]">{row.venueName}</div>
                          <div className="text-[11px] text-[#574941]">
                            {[row.inputAddress, row.postalCode, row.municipality]
                              .filter(Boolean)
                              .join(', ') || '—'}
                          </div>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {row.status === 'resolved' ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                              <CheckCircle2 className="h-3 w-3" strokeWidth={2} />
                              Ratkaistu
                            </span>
                          ) : row.status === 'rejected-outside-pks' ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                              <AlertTriangle className="h-3 w-3" strokeWidth={2} />
                              PKS ulkopuolella
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-900">
                              <XCircle className="h-3 w-3" strokeWidth={2} />
                              {row.status === 'error' ? 'Virhe' : 'Ei osumaa'}
                            </span>
                          )}
                          {row.matchedTier && (
                            <div className="mt-1 text-[11px] font-medium text-[#2F5D50]">
                              {TIER_LABELS[row.matchedTier] ?? row.matchedTier}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {row.queryUsed && (
                            <div className="font-mono text-[11px] text-[#2E211B]">
                              haku: {row.queryUsed}
                            </div>
                          )}
                          {row.matchedLabel && (
                            <div className="text-[11px] text-[#2F5D50]">
                              osuma: {row.matchedLabel}
                              {row.lat !== null && row.lon !== null
                                ? ` (${row.lat.toFixed(5)}, ${row.lon.toFixed(5)})`
                                : ''}
                            </div>
                          )}
                          {row.reason && (
                            <div className="text-[11px] text-[#574941]">{row.reason}</div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
