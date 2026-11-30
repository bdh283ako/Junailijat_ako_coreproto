'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import type {
  AuthenticatedGoogleUser,
  DbCommitFeedEntry,
  DbSyncStatus,
  DemoSelectionEvent,
  FloatingPos,
} from './protoData'
import { FloatingDockWindow } from './FloatingDockWindow'

export interface FeedSourcesMeta {
  karoCount: number
  lahellaCount: number
  linkedEventsCount: number
  seurakunnatCount?: number
  provider?: 'akocoreproto-antigravity' | 'legacy-api-events'
}

export interface AgSyncRunDebug {
  runId?: number
  source: string
  startedAt?: string
  fetchedAt?: string
  status: string
  rawCount?: number
  filteredCount?: number
  upsertedCount?: number
  expiredCount?: number
  durationMs?: number
}

export interface EventFeedDebug {
  httpStatus: number | null
  errorDetail?: string
  count: number
  lahellaCount?: number
  provider?: 'akocoreproto-antigravity' | 'legacy-api-events'
  endpoint?: string
  totalInDb?: number
  countsByCategory?: Record<string, number>
  countsByMunicipality?: Record<string, number>
  syncMeta?: {
    lastSyncedAt?: string | null
    latestRuns?: AgSyncRunDebug[]
  }
  sourceTiming?: {
    responseTimeoutMs: number
    lahellaTimeoutMs: number
    linkedEventsTimeoutMs: number
    eventPulseTimeoutMs: number
    kauniainenTimeoutMs: number
  }
  lahellaDebug?: {
    rawItems?: number
    pksItems?: number
    familyItems?: number
    filteredItems?: number
    pagesFetched?: number
    elapsedMs?: number
  }
}

function formatSyncTimestamp(iso?: string | null): string {
  if (!iso) return 'ei synkattu'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('fi-FI', {
    day: 'numeric',
    month: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Helsinki',
  })
}

const SOURCE_SHORT_LABELS: Record<string, string> = {
  'linked-events': 'LE',
  lahella: 'Lähellä',
  seurakunnat: 'Srk',
  'kauniainen-web': 'Kauniainen',
}

export function DebugMonitorPanels({
  showDemoMonitor,
  showNerdDbFloat,
  currentUser,
  demoFloatPos,
  dbFloatPos,
  onDemoPosChange,
  onDbPosChange,
  onCloseDemoMonitor,
  onCloseNerdDbFloat,
  attendingIds,
  matchedIds,
  dismissedIds,
  profile,
  eventFeedStatus,
  eventFeedDebug,
  eventFeedSources,
  onRefreshEvents,
  demoSelections,
  mongoRevision,
  dbSyncStatus,
  latestDbEntry,
  dbFeedLog,
  onOpenStoreInspector,
}: {
  showDemoMonitor: boolean
  showNerdDbFloat: boolean
  currentUser: AuthenticatedGoogleUser | null
  demoFloatPos: FloatingPos | null
  dbFloatPos: FloatingPos | null
  onDemoPosChange: (next: FloatingPos) => void
  onDbPosChange: (next: FloatingPos) => void
  onCloseDemoMonitor: () => void
  onCloseNerdDbFloat: () => void
  attendingIds: string[]
  matchedIds: string[]
  dismissedIds: string[]
  profile: {
    homeCity: string
    filters: {
      maxDistanceKm: number
    }
  }
  eventFeedStatus: 'loading' | 'live-api' | 'fallback'
  eventFeedDebug: EventFeedDebug
  eventFeedSources: FeedSourcesMeta | null
  onRefreshEvents: () => void
  demoSelections: DemoSelectionEvent[]
  mongoRevision: number
  dbSyncStatus: DbSyncStatus
  latestDbEntry: DbCommitFeedEntry | null
  dbFeedLog: DbCommitFeedEntry[]
  onOpenStoreInspector: () => void
}) {
  const isAgProvider =
    eventFeedSources?.provider === 'akocoreproto-antigravity' ||
    eventFeedDebug.provider === 'akocoreproto-antigravity'

  const [browserOrigin, setBrowserOrigin] = useState<string>('')
  const [syncingFeeds, setSyncingFeeds] = useState(false)
  const [syncFeedback, setSyncFeedback] = useState<{
    tone: 'ok' | 'error'
    text: string
  } | null>(null)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setBrowserOrigin(window.location.origin)
    }
  }, [])

  const handleSyncFeedsNow = async () => {
    if (syncingFeeds) return
    setSyncingFeeds(true)
    setSyncFeedback(null)
    const startedAt = Date.now()
    try {
      const res = await fetch('/api/akocoreproto-antigravity/feeds/sync', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      })
      const payload = (await res.json().catch(() => null)) as {
        error?: string
        summary?: { totalUpserted?: number }
      } | null
      if (!res.ok) {
        const msg =
          res.status === 401 || res.status === 403
            ? `HTTP ${res.status}: vaatii /tuki-oikeudet`
            : payload?.error || `HTTP ${res.status}`
        setSyncFeedback({ tone: 'error', text: msg })
        return
      }
      const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1)
      setSyncFeedback({ tone: 'ok', text: `Synkattu (${elapsedSec}s) — päivitetään näkymä…` })
      onRefreshEvents()
    } catch (err) {
      setSyncFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Synkkaus epäonnistui',
      })
    } finally {
      setSyncingFeeds(false)
    }
  }

  const endpointLabel =
    eventFeedDebug.endpoint ??
    (isAgProvider ? '/api/akocoreproto-antigravity/events' : '/api/events')

  const familyCategoryCount = eventFeedDebug.countsByCategory?.['perhe-ja-harrastus']
  const supportCategoryCount = eventFeedDebug.countsByCategory?.['tuki-ja-mielenterveys']
  const latestRuns = eventFeedDebug.syncMeta?.latestRuns ?? []
  const municipalities = eventFeedDebug.countsByMunicipality

  return (
    <>
      {showDemoMonitor && (
        <FloatingDockWindow
          title={
            isAgProvider
              ? currentUser
                ? `AG_FEED // ${currentUser.id}`
                : 'AG_FEED // SEURANTA'
              : currentUser
                ? `DEMO_SEURANTA (${currentUser.id})`
                : 'DEMO_SEURANTA'
          }
          badge={isAgProvider ? 'AG_PG' : 'LEGACY'}
          pos={demoFloatPos}
          defaultPositionClass="top-16 right-3"
          onPosChange={onDemoPosChange}
          onClose={onCloseDemoMonitor}
          headerToneClass="bg-zinc-900 text-amber-400"
          borderToneClass="border-amber-500/40"
        >
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/90 px-2 py-1.5 font-mono text-[9px] space-y-0.5 text-zinc-300">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-zinc-200" title={browserOrigin || '—'}>
                env: {browserOrigin ? browserOrigin.replace(/^https?:\/\//, '') : '—'}
              </span>
              <span
                className={
                  isAgProvider
                    ? 'shrink-0 text-emerald-400 font-bold'
                    : 'shrink-0 text-amber-300 font-bold'
                }
              >
                {isAgProvider ? '● AG Postgres' : '● Legacy'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">
                auth:{' '}
                <span className={currentUser ? 'text-emerald-300' : 'text-zinc-400'}>
                  {currentUser ? currentUser.email : 'Vierailija'}
                </span>
              </span>
              <span className="shrink-0 text-zinc-400">db:{dbSyncStatus}</span>
            </div>
          </div>

          <div className="flex items-center justify-between font-mono text-[10px] text-zinc-400">
            <span>
              evt:{attendingIds.length} match:{matchedIds.length} skip:{dismissedIds.length}
            </span>
            <span className="text-orange-300">
              {profile.homeCity} ≤{profile.filters.maxDistanceKm}km
            </span>
          </div>

          <div
            className={`rounded-lg px-2.5 py-2 border font-mono text-[10px] space-y-1.5 ${
              eventFeedStatus === 'live-api'
                ? 'bg-[var(--color-accent)] text-white border-[var(--color-accent)]'
                : eventFeedStatus === 'loading'
                  ? 'bg-zinc-900 border-zinc-700 text-zinc-300'
                  : 'bg-rose-950/60 border-rose-700/50 text-rose-300'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold truncate" title={endpointLabel}>
                {isAgProvider ? 'AG /events' : endpointLabel}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <span>
                  {eventFeedStatus === 'loading'
                    ? 'LOADING...'
                    : eventFeedDebug.httpStatus
                      ? `HTTP ${eventFeedDebug.httpStatus}`
                      : 'NET_ERR'}
                </span>
                <button
                  type="button"
                  disabled={eventFeedStatus === 'loading'}
                  onClick={onRefreshEvents}
                  className="rounded-md bg-black/40 px-2 py-0.5 text-[9px] font-bold text-amber-200 hover:bg-black/70 disabled:opacity-50"
                >
                  ↻ Päivitä
                </button>
              </div>
            </div>

            {eventFeedDebug.errorDetail ? (
              <p className="text-[9px] text-rose-200 break-words">{eventFeedDebug.errorDetail}</p>
            ) : (
              eventFeedStatus === 'live-api' && (
                <div className="space-y-0.5 text-[9px] text-white/95">
                  <p>
                    OK • näytöllä {eventFeedDebug.count}
                    {isAgProvider ? (
                      <>
                        {' '}
                        (LE:{eventFeedSources?.linkedEventsCount ?? 0} | Lähellä:
                        {eventFeedSources?.lahellaCount ?? 0} | Srk:
                        {eventFeedSources?.seurakunnatCount ?? 0})
                      </>
                    ) : (
                      <>
                        {' '}
                        (LE:{eventFeedSources?.linkedEventsCount ?? 0} | Lähellä:
                        {eventFeedSources?.lahellaCount ?? 0} | EP:
                        {eventFeedSources?.karoCount ?? 0})
                      </>
                    )}
                  </p>
                  {isAgProvider &&
                    (typeof familyCategoryCount === 'number' ||
                      typeof supportCategoryCount === 'number') && (
                      <p className="text-white/80">
                        kanta • perhe:{familyCategoryCount ?? 0} | tuki:{supportCategoryCount ?? 0}
                      </p>
                    )}
                </div>
              )
            )}

            {!isAgProvider && eventFeedDebug.sourceTiming && (
              <p className="text-[9px] text-zinc-200">
                timeout • L:{eventFeedDebug.sourceTiming.lahellaTimeoutMs} ms | LE:
                {eventFeedDebug.sourceTiming.linkedEventsTimeoutMs} ms | EP:
                {eventFeedDebug.sourceTiming.eventPulseTimeoutMs} ms
              </p>
            )}
            {!isAgProvider && eventFeedDebug.lahellaDebug && (
              <p className="text-[9px] text-zinc-200">
                Lähellä • raakaa {eventFeedDebug.lahellaDebug.rawItems ?? 0} | PKS{' '}
                {eventFeedDebug.lahellaDebug.pksItems ?? 0} | perhe{' '}
                {eventFeedDebug.lahellaDebug.familyItems ?? 0} | suod.{' '}
                {eventFeedDebug.lahellaDebug.filteredItems ?? 0}
                {typeof eventFeedDebug.lahellaDebug.elapsedMs === 'number'
                  ? ` | ${eventFeedDebug.lahellaDebug.elapsedMs} ms`
                  : ''}
              </p>
            )}

            <div className="rounded-lg border border-zinc-700/80 bg-zinc-900/95 p-1.5 text-[9px] text-zinc-200">
              <p className="mb-1 font-bold text-zinc-300">KARTTAMARKKERIEN LÄHDEVÄRIT</p>
              <div className="flex flex-wrap gap-x-2.5 gap-y-1">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full border border-white bg-[#9E4B16]" />
                  Linked Events
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full border border-white bg-[#BE5518]" />
                  Lähellä.fi
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full border border-white bg-[#6B3F79]" />
                  {isAgProvider ? 'Seurakunnat' : 'EventPulse'}
                </span>
              </div>
            </div>
          </div>

          <div className="bg-zinc-900 rounded-lg px-2 py-1.5 border border-zinc-800 font-mono text-[10px] text-zinc-200 truncate">
            {demoSelections[0]
              ? `[${demoSelections[0].time}] ${demoSelections[0].action}: ${demoSelections[0].detail}`
              : 'READY'}
          </div>
          {demoSelections.length > 1 && (
            <div className="max-h-14 overflow-y-auto space-y-0.5 font-mono text-[9px] text-zinc-400">
              {demoSelections.slice(1, 5).map((item) => (
                <div key={item.id} className="truncate">
                  [{item.time}] {item.action} → {item.detail}
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-white/10 font-mono text-[9px]">
            <Link
              href="/tuki"
              className="rounded-md bg-zinc-800 px-2 py-1 font-bold text-amber-300 hover:bg-zinc-700"
            >
              Tukikonsoli (/tuki) →
            </Link>
            <Link
              href="/akocoreproto-antigravity"
              className="rounded-md bg-zinc-800 px-2 py-1 font-bold text-zinc-200 hover:bg-zinc-700"
            >
              AG-vertailu →
            </Link>
          </div>
        </FloatingDockWindow>
      )}

      {showNerdDbFloat && (
        <FloatingDockWindow
          title={`POSTGRESQL // AG + REV #${mongoRevision}`}
          badge={dbSyncStatus.toUpperCase()}
          pos={dbFloatPos}
          defaultPositionClass="bottom-4 right-3"
          onPosChange={onDbPosChange}
          onClose={onCloseNerdDbFloat}
          headerToneClass="bg-indigo-950 text-[var(--color-accent-soft)]"
          borderToneClass="border-indigo-500/50"
        >
          {isAgProvider && (
            <div className="rounded-lg border border-indigo-500/30 bg-indigo-950/50 p-2 font-mono text-[9px] space-y-1.5">
              <div className="flex items-center justify-between gap-1.5 text-indigo-200">
                <div className="min-w-0">
                  <span className="font-bold">ag_sync_runs</span>{' '}
                  <span className="text-indigo-300/90">
                    ({formatSyncTimestamp(eventFeedDebug.syncMeta?.lastSyncedAt)})
                  </span>
                </div>
                <button
                  type="button"
                  disabled={syncingFeeds}
                  onClick={() => void handleSyncFeedsNow()}
                  className="shrink-0 rounded-md bg-emerald-700 hover:bg-emerald-600 px-2 py-0.5 text-[9px] font-bold text-white disabled:opacity-50"
                >
                  {syncingFeeds ? 'Synkataan…' : '↻ Synkkaa lähteet'}
                </button>
              </div>
              {syncFeedback && (
                <p
                  className={
                    syncFeedback.tone === 'ok'
                      ? 'text-[9px] text-emerald-300'
                      : 'text-[9px] text-rose-300 break-words'
                  }
                >
                  {syncFeedback.text}
                </p>
              )}
              {latestRuns.length > 0 ? (
                <div className="space-y-0.5 text-zinc-200">
                  {latestRuns.map((run) => (
                    <div
                      key={`${run.source}-${run.runId ?? ''}`}
                      className="flex items-center justify-between gap-2"
                    >
                      <span>
                        <span
                          className={
                            run.status === 'ok'
                              ? 'text-emerald-400'
                              : run.status === 'partial'
                                ? 'text-amber-300'
                                : 'text-rose-400'
                          }
                        >
                          ●
                        </span>{' '}
                        {SOURCE_SHORT_LABELS[run.source] ?? run.source}
                      </span>
                      <span className="text-zinc-300">
                        {run.rawCount ?? 0}→{run.upsertedCount ?? 0}
                        {typeof run.durationMs === 'number' ? ` (${run.durationMs}ms)` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-indigo-300">Ei synkkausajoja vielä.</p>
              )}
              {municipalities && Object.keys(municipalities).length > 0 && (
                <div className="pt-1 border-t border-white/10 text-indigo-200/90 flex flex-wrap gap-x-2">
                  {Object.entries(municipalities).map(([city, cnt]) => (
                    <span key={city}>
                      {city.slice(0, 3)}:{cnt}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {latestDbEntry ? (
            <div className="space-y-1 font-mono text-[10px]">
              <p className="text-[var(--color-accent-soft)] break-all">
                {latestDbEntry.terminalLine}
              </p>
              <p className="text-[var(--color-accent-soft)]/90">{latestDbEntry.diffStamp}</p>
              <p className="text-fuchsia-300 italic">&gt; {latestDbEntry.quip}</p>
            </div>
          ) : (
            <p className="font-mono text-[10px] text-indigo-300">
              {currentUser
                ? `profiilikanta valmis (family-${currentUser.id}) — odottaa tallennusta...`
                : 'profiilikanta: kirjaudu Google-tilillä avataksesi backscrollin'}
            </p>
          )}

          <div className="flex items-center justify-between pt-1 border-t border-white/10">
            <span className="font-mono text-[9px] text-indigo-300">
              profiilifeedi: {dbFeedLog.length} riviä
            </span>
            {currentUser && (
              <button
                type="button"
                onClick={onOpenStoreInspector}
                className="px-2 py-1 rounded-md bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-mono text-[10px] font-bold"
              >
                Avaa backscroll →
              </button>
            )}
          </div>
        </FloatingDockWindow>
      )}
    </>
  )
}
