'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Copy, ExternalLink, ListFilter, RefreshCw, Search, Sparkles } from 'lucide-react'
import type {
  DedupEventItem,
  DuplicateListResult,
  RunDeduplicationResult,
} from '@/lib/akocoreproto-antigravity/deduplication'

function formatTimeFi(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('fi-FI', { dateStyle: 'short', timeStyle: 'short' })
}

const SOURCE_LABELS: Record<string, string> = {
  'linked-events': 'Linked Events',
  lahella: 'Lähellä.fi',
  seurakunnat: 'Seurakunnat',
  'karo-eventpulse': 'Karo EventPulse',
  'kauniainen-web': 'Kauniainen',
}

interface DedupLogRow {
  id: string
  canonical: DedupEventItem
  duplicate: DedupEventItem
}

export default function TukiDuplicatesPanel({ refreshToken }: { refreshToken: number }) {
  const [data, setData] = useState<DuplicateListResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState<'deterministic' | 'genai' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [lastRunSummary, setLastRunSummary] = useState<RunDeduplicationResult | null>(null)

  // Lokin haku ja suodattimet
  const [viewMode, setViewMode] = useState<'log' | 'groups'>('log')
  const [searchQuery, setSearchQuery] = useState('')
  const [methodFilter, setMethodFilter] = useState<'all' | 'deterministic' | 'genai'>('all')
  const [sourceFilter, setSourceFilter] = useState<string>('all')
  const [cityFilter, setCityFilter] = useState<string>('all')

  const loadDuplicates = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/akocoreproto-antigravity/tuki/duplicates', {
        cache: 'no-store',
      })
      const payload = (await res.json()) as DuplicateListResult & { error?: string }
      if (!res.ok) {
        throw new Error(payload.error || `Duplikaattilistan haku epäonnistui (HTTP ${res.status}).`)
      }
      setData(payload)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Duplikaattilistan haku epäonnistui.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadDuplicates()
  }, [loadDuplicates, refreshToken])

  const triggerDeduplication = async (useGemini: boolean) => {
    setRunning(useGemini ? 'genai' : 'deterministic')
    setError(null)
    try {
      const res = await fetch('/api/akocoreproto-antigravity/tuki/duplicates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ useGemini }),
      })
      const payload = (await res.json()) as DuplicateListResult & {
        runSummary?: RunDeduplicationResult
        error?: string
      }
      if (!res.ok) {
        throw new Error(payload.error || `Duplikaattipäättely epäonnistui (HTTP ${res.status}).`)
      }
      setData(payload)
      setLastRunSummary(payload.runSummary ?? null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Duplikaattipäättely epäonnistui.')
    } finally {
      setRunning(null)
    }
  }

  const allLogRows = useMemo<DedupLogRow[]>(() => {
    if (!data) return []
    const rows: DedupLogRow[] = []
    for (const group of data.groups) {
      for (const duplicate of group.duplicates) {
        rows.push({
          id: `${group.canonical.id}__${duplicate.id}`,
          canonical: group.canonical,
          duplicate,
        })
      }
    }
    return rows
  }, [data])

  const availableCities = useMemo(() => {
    const cities = new Set<string>()
    for (const row of allLogRows) {
      if (row.canonical.municipality) cities.add(row.canonical.municipality)
      if (row.duplicate.municipality) cities.add(row.duplicate.municipality)
    }
    return Array.from(cities).sort((a, b) => a.localeCompare(b, 'fi'))
  }, [allLogRows])

  const filteredLogRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return allLogRows.filter(({ canonical, duplicate }) => {
      if (methodFilter !== 'all') {
        const effectiveMethod = duplicate.dedupMethod === 'genai' ? 'genai' : 'deterministic'
        if (effectiveMethod !== methodFilter) return false
      }
      if (sourceFilter !== 'all') {
        if (duplicate.source !== sourceFilter && canonical.source !== sourceFilter) return false
      }
      if (cityFilter !== 'all') {
        const cityLower = cityFilter.toLowerCase()
        const matchesCity =
          (duplicate.municipality ?? '').toLowerCase() === cityLower ||
          (canonical.municipality ?? '').toLowerCase() === cityLower
        if (!matchesCity) return false
      }
      if (q) {
        const haystack = [
          duplicate.title,
          duplicate.venueName,
          duplicate.streetAddress ?? '',
          duplicate.municipality ?? '',
          duplicate.source,
          duplicate.sourceId,
          duplicate.dedupReason ?? '',
          canonical.title,
          canonical.venueName,
          canonical.municipality ?? '',
          canonical.source,
          canonical.sourceId,
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(q)) return false
      }
      return true
    })
  }, [allLogRows, searchQuery, methodFilter, sourceFilter, cityFilter])

  const filteredGroups = useMemo(() => {
    if (!data) return []
    const allowedDupIds = new Set(filteredLogRows.map((r) => r.duplicate.id))
    return data.groups
      .map((group) => ({
        ...group,
        duplicates: group.duplicates.filter((d) => allowedDupIds.has(d.id)),
      }))
      .filter((group) => group.duplicates.length > 0)
  }, [data, filteredLogRows])

  const hasActiveFilter =
    searchQuery.trim().length > 0 ||
    methodFilter !== 'all' ||
    sourceFilter !== 'all' ||
    cityFilter !== 'all'

  return (
    <section aria-labelledby="tuki-duplicates-heading" className="space-y-4">
      <div className="rounded-2xl border border-[#7E7A70]/50 bg-white p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="tuki-duplicates-heading"
              className="text-base font-bold text-[#2E211B] flex items-center gap-2"
            >
              <Copy aria-hidden="true" className="h-4 w-4 text-[#9E4B16]" strokeWidth={2} />
              Duplikaattipäättelyn loki &amp; ryhmät (vain katselu)
            </h2>
            <p className="mt-1 text-xs text-[#574941]">
              Kaikki raakarivit säilytetään <code>ag_events</code>-tietokannassa. Loki näyttää
              tarkasti, mitkä tapahtumat deterministinen päättely (tai Gemini-tarkistus) yhdisti
              ensisijaiseen tapahtumaan ja jätti pois julkisesta syötteestä.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={running !== null}
              onClick={() => void triggerDeduplication(false)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#7E7A70] bg-white px-3 py-1.5 text-xs font-semibold text-[#2E211B] hover:bg-[#F7F6F3] disabled:opacity-50"
            >
              <RefreshCw
                aria-hidden="true"
                className={`h-3.5 w-3.5 ${running === 'deterministic' ? 'animate-spin' : ''}`}
                strokeWidth={2}
              />
              {running === 'deterministic' ? 'Lasketaan…' : 'Päivitä deterministinen päättely'}
            </button>

            <button
              type="button"
              disabled={running !== null || data?.geminiConfigured === false}
              onClick={() => void triggerDeduplication(true)}
              title={
                data?.geminiConfigured === false
                  ? 'GEMINI_API_KEY ei ole asetettu'
                  : 'Ajaa deterministisen päättelyn ja tarkistaa harmaan alueen parit Gemini API:lla (max 10 paria)'
              }
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#2F5D50] px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Sparkles aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
              {running === 'genai' ? 'Tarkistetaan Geminillä…' : 'Tarkista harmaa alue Geminillä'}
            </button>
          </div>
        </div>

        {data && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="rounded-xl border border-[#7E7A70]/35 bg-[#F7F6F3] p-2.5">
              <div className="text-[11px] text-[#574941]">Duplikaattiryhmiä</div>
              <div className="mt-0.5 text-lg font-extrabold text-[#2E211B]">{data.totalGroups}</div>
            </div>
            <div className="rounded-xl border border-[#7E7A70]/35 bg-[#F7F6F3] p-2.5">
              <div className="text-[11px] text-[#574941]">Syötteestä piilotettu</div>
              <div className="mt-0.5 text-lg font-extrabold text-[#9E4B16]">
                {data.totalDuplicateEvents}
              </div>
            </div>
            <div className="rounded-xl border border-[#7E7A70]/35 bg-[#F7F6F3] p-2.5">
              <div className="text-[11px] text-[#574941]">Deterministisiä</div>
              <div className="mt-0.5 text-lg font-extrabold text-[#2E211B]">
                {data.byMethod.deterministic}
              </div>
            </div>
            <div className="rounded-xl border border-[#7E7A70]/35 bg-[#F7F6F3] p-2.5">
              <div className="text-[11px] text-[#574941]">Gemini-varmennettuja</div>
              <div className="mt-0.5 text-lg font-extrabold text-[#2F5D50]">
                {data.byMethod.genai}
              </div>
            </div>
          </div>
        )}

        {/* Haku- ja suodatinpalkki */}
        <div className="rounded-xl border border-[#7E7A70]/35 bg-[#F7F6F3] p-3 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[220px] flex-1">
              <span className="sr-only">Hae duplikaattilokista</span>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#574941]"
                strokeWidth={2}
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Hae otsikolla, paikalla, kunnalla, source ID:llä tai perustelulla…"
                className="min-h-10 w-full rounded-xl border border-[#7E7A70]/50 bg-white pl-9 pr-3 text-xs text-[#2E211B] placeholder:text-[#574941]"
              />
            </label>

            <select
              aria-label="Suodata päättelytavan mukaan"
              value={methodFilter}
              onChange={(e) =>
                setMethodFilter(e.target.value as 'all' | 'deterministic' | 'genai')
              }
              className="min-h-10 rounded-xl border border-[#7E7A70]/50 bg-white px-2.5 text-xs font-semibold text-[#2E211B]"
            >
              <option value="all">Kaikki päättelyt</option>
              <option value="deterministic">Vain deterministinen</option>
              <option value="genai">Vain Gemini</option>
            </select>

            <select
              aria-label="Suodata lähteen mukaan"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="min-h-10 rounded-xl border border-[#7E7A70]/50 bg-white px-2.5 text-xs font-semibold text-[#2E211B]"
            >
              <option value="all">Kaikki lähteet</option>
              <option value="linked-events">Linked Events</option>
              <option value="lahella">Lähellä.fi</option>
              <option value="seurakunnat">Seurakunnat</option>
            </select>

            <select
              aria-label="Suodata kunnan mukaan"
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              className="min-h-10 rounded-xl border border-[#7E7A70]/50 bg-white px-2.5 text-xs font-semibold text-[#2E211B]"
            >
              <option value="all">Kaikki kunnat</option>
              {availableCities.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#574941]">
              <ListFilter aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
              <span>
                Näytetään <strong>{filteredLogRows.length}</strong> / {allLogRows.length} lokiriviä
                ({filteredGroups.length} ryhmää)
              </span>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('')
                    setMethodFilter('all')
                    setSourceFilter('all')
                    setCityFilter('all')
                  }}
                  className="font-semibold text-[#9E4B16] underline hover:no-underline"
                >
                  Tyhjennä suodattimet
                </button>
              )}
            </div>

            <div className="inline-flex rounded-xl border border-[#7E7A70]/40 bg-white p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                aria-pressed={viewMode === 'log'}
                onClick={() => setViewMode('log')}
                className={`rounded-lg px-2.5 py-1 transition-colors ${
                  viewMode === 'log'
                    ? 'bg-[#2E211B] text-white'
                    : 'text-[#2E211B] hover:bg-[#F7F6F3]'
                }`}
              >
                Loki (taulukko)
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'groups'}
                onClick={() => setViewMode('groups')}
                className={`rounded-lg px-2.5 py-1 transition-colors ${
                  viewMode === 'groups'
                    ? 'bg-[#2E211B] text-white'
                    : 'text-[#2E211B] hover:bg-[#F7F6F3]'
                }`}
              >
                Ryhmäkortit
              </button>
            </div>
          </div>
        </div>

        {lastRunSummary && (
          <p
            role="status"
            className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-950"
          >
            Skannattiin <strong>{lastRunSummary.scannedEvents}</strong> aktiivista tapahtumaa →{' '}
            <strong>{lastRunSummary.groupsFound}</strong> ryhmää,{' '}
            <strong>{lastRunSummary.duplicatesMarked}</strong> duplikaattia (deterministiset:{' '}
            {lastRunSummary.deterministicMarked}, Gemini: {lastRunSummary.genaiMarked} /{' '}
            {lastRunSummary.genaiCandidatesChecked} tarkistettua paria
            {lastRunSummary.genaiModel ? `, malli ${lastRunSummary.genaiModel}` : ''}
            {lastRunSummary.genaiSkippedReason ? ` — huom: ${lastRunSummary.genaiSkippedReason}` : ''}
            ).
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900"
          >
            {error}
          </p>
        )}
      </div>

      {loading && !data ? (
        <div className="rounded-2xl border border-[#7E7A70]/40 bg-white p-6 text-center text-xs text-[#574941]">
          Ladataan duplikaattilokia…
        </div>
      ) : filteredLogRows.length === 0 ? (
        <div className="rounded-2xl border border-[#7E7A70]/40 bg-white p-6 text-center text-xs text-[#574941]">
          {allLogRows.length === 0
            ? 'Ei tunnistettuja aktiivisia duplikaatteja tällä hetkellä. Voit ajaa tarkistuksen yllä olevista painikkeista.'
            : 'Yksikään duplikaattilokin rivi ei vastaa valittuja hakuehtoja.'}
        </div>
      ) : viewMode === 'log' ? (
        <div className="overflow-x-auto rounded-2xl border border-[#7E7A70]/45 bg-white">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <caption className="sr-only">
              Duplikaattipäättelyn loki yhdistetyistä ja syötteestä piilotetuista tapahtumista
            </caption>
            <thead className="border-b border-[#7E7A70]/35 bg-[#F7F6F3] text-[11px] uppercase tracking-wide text-[#574941]">
              <tr>
                <th scope="col" className="px-3 py-2.5 font-bold">
                  Aika &amp; kunta
                </th>
                <th scope="col" className="px-3 py-2.5 font-bold">
                  Piilotettu / yhdistetty (duplikaatti)
                </th>
                <th scope="col" className="px-3 py-2.5 font-bold">
                  Ensisijainen (näkyy syötteessä)
                </th>
                <th scope="col" className="px-3 py-2.5 font-bold">
                  Päättely &amp; perustelu
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#7E7A70]/25">
              {filteredLogRows.map(({ id, canonical, duplicate }) => (
                <tr key={id} className="align-top hover:bg-[#F7F6F3]/60">
                  <td className="px-3 py-2.5 whitespace-nowrap text-[#2E211B]">
                    <div className="font-semibold">{formatTimeFi(duplicate.startTime)}</div>
                    <div className="text-[11px] text-[#574941]">
                      {duplicate.municipality || canonical.municipality || 'PKS'}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="rounded-full bg-[#9E4B16] px-2 py-0.5 text-[10px] font-bold text-white">
                        {SOURCE_LABELS[duplicate.source] ?? duplicate.source}
                      </span>
                      <span className="text-[10px] text-[#574941]">
                        geo: {duplicate.geoConfidence}
                      </span>
                    </div>
                    <div className="mt-1 font-semibold text-[#2E211B]">{duplicate.title}</div>
                    <div className="text-[11px] text-[#574941]">
                      {duplicate.venueName}
                      {duplicate.streetAddress ? `, ${duplicate.streetAddress}` : ''}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-[#574941]">
                      <span>id: {duplicate.sourceId}</span>
                      {duplicate.url && (
                        <a
                          href={duplicate.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-sans font-semibold text-[#9E4B16] underline hover:text-[#7c3910]"
                        >
                          Avaa lähde
                          <ExternalLink aria-hidden="true" className="h-3 w-3" strokeWidth={2} />
                        </a>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="rounded-full bg-[#2F5D50] px-2 py-0.5 text-[10px] font-bold text-white">
                        {SOURCE_LABELS[canonical.source] ?? canonical.source}
                      </span>
                      <span className="text-[10px] text-[#574941]">
                        geo: {canonical.geoConfidence}
                      </span>
                    </div>
                    <div className="mt-1 font-semibold text-[#2E211B]">{canonical.title}</div>
                    <div className="text-[11px] text-[#574941]">
                      {canonical.venueName}
                      {canonical.streetAddress ? `, ${canonical.streetAddress}` : ''}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-[#574941]">
                      <span>id: {canonical.sourceId}</span>
                      {canonical.url && (
                        <a
                          href={canonical.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-sans font-semibold text-[#2F5D50] underline hover:text-[#1A3C34]"
                        >
                          Avaa lähde
                          <ExternalLink aria-hidden="true" className="h-3 w-3" strokeWidth={2} />
                        </a>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          duplicate.dedupMethod === 'genai'
                            ? 'bg-[#E7F1EF] text-[#1A3C34]'
                            : 'bg-stone-200 text-[#2E211B]'
                        }`}
                      >
                        {duplicate.dedupMethod === 'genai' ? 'Gemini' : 'Deterministinen'}
                      </span>
                      {typeof duplicate.dedupConfidence === 'number' && (
                        <span className="font-mono text-[11px] font-semibold text-[#2E211B]">
                          {Math.round(duplicate.dedupConfidence * 100)} %
                        </span>
                      )}
                    </div>
                    {duplicate.dedupReason && (
                      <p className="mt-1 text-[11px] leading-snug text-[#574941]">
                        {duplicate.dedupReason}
                      </p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredGroups.map((group) => (
            <article
              key={group.canonical.id}
              className="rounded-2xl border border-[#7E7A70]/45 bg-white p-4 space-y-2.5"
            >
              <div className="rounded-xl border border-[#2F5D50]/40 bg-[#E7F1EF]/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                    <span className="rounded-full bg-[#2F5D50] px-2 py-0.5 text-white">
                      Ensisijainen (näkyy syötteessä)
                    </span>
                    <span className="rounded-full border border-[#2F5D50]/30 bg-white px-2 py-0.5 text-[#1A3C34]">
                      {SOURCE_LABELS[group.canonical.source] ?? group.canonical.source}
                    </span>
                    <span className="rounded-full bg-white/80 px-2 py-0.5 text-[#574941]">
                      geo: {group.canonical.geoConfidence}
                    </span>
                  </div>
                  {group.canonical.url && (
                    <a
                      href={group.canonical.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1A3C34] underline"
                    >
                      Lähde
                      <ExternalLink aria-hidden="true" className="h-3 w-3" strokeWidth={2} />
                    </a>
                  )}
                </div>
                <h3 className="mt-1.5 text-sm font-bold text-[#2E211B]">{group.canonical.title}</h3>
                <p className="mt-0.5 text-xs text-[#574941]">
                  {formatTimeFi(group.canonical.startTime)} • {group.canonical.venueName}
                  {group.canonical.streetAddress ? `, ${group.canonical.streetAddress}` : ''}
                  {group.canonical.municipality ? ` (${group.canonical.municipality})` : ''}
                </p>
              </div>

              <div className="space-y-1.5 pl-2 border-l-2 border-[#9E4B16]/40">
                {group.duplicates.map((dup) => (
                  <div
                    key={dup.id}
                    className="rounded-xl border border-[#7E7A70]/35 bg-[#F7F6F3] p-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                        <span className="rounded-full bg-[#9E4B16] px-2 py-0.5 text-white">
                          Duplikaatti ({dup.dedupMethod === 'genai' ? 'Gemini' : 'Deterministinen'})
                        </span>
                        <span className="rounded-full border border-[#7E7A70]/40 bg-white px-2 py-0.5 text-[#2E211B]">
                          {SOURCE_LABELS[dup.source] ?? dup.source}
                        </span>
                        {typeof dup.dedupConfidence === 'number' && (
                          <span className="font-mono text-[11px] text-[#574941]">
                            {Math.round(dup.dedupConfidence * 100)} %
                          </span>
                        )}
                        <span className="text-[11px] text-[#574941]">geo: {dup.geoConfidence}</span>
                      </div>
                      {dup.url && (
                        <a
                          href={dup.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9E4B16] underline"
                        >
                          Lähde
                          <ExternalLink aria-hidden="true" className="h-3 w-3" strokeWidth={2} />
                        </a>
                      )}
                    </div>
                    <p className="mt-1 font-semibold text-[#2E211B]">{dup.title}</p>
                    <p className="text-[11px] text-[#574941]">
                      {formatTimeFi(dup.startTime)} • {dup.venueName}
                      {dup.streetAddress ? `, ${dup.streetAddress}` : ''}
                      {dup.municipality ? ` (${dup.municipality})` : ''}
                    </p>
                    {dup.dedupReason && (
                      <p className="mt-1 text-[11px] italic text-[#574941]">
                        Perustelu: {dup.dedupReason}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
