'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Database,
  ExternalLink,
  FileJson,
  Filter,
  GitCompare,
  HeartHandshake,
  MapPin,
  RefreshCw,
  Repeat,
  Search,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react'
import { CANONICAL_AGE_FILTERS } from '@/lib/perhepiiri/eventTaxonomy'
import { PKS_CITIES } from '@/lib/perhepiiri/pksAreas'
import type {
  CanonicalEvent,
  ClassificationMethod,
  ContentCategory,
  FeedSourceId,
  GeoConfidence,
} from '@/lib/akocoreproto-antigravity'

interface SyncRunSummary {
  runId: number
  source: FeedSourceId
  startedAt: string
  fetchedAt: string
  status: 'ok' | 'partial' | 'error'
  rawCount: number
  filteredCount: number
  upsertedCount: number
  expiredCount: number
  durationMs: number
  error?: string
}

interface EventsApiResponse {
  events: CanonicalEvent[]
  total: number
  countsBySource: Record<FeedSourceId, number>
  countsByCategory?: Record<ContentCategory, number>
  countsByMunicipality: Record<string, number>
  syncMeta: {
    lastSyncedAt: string | null
    latestRuns: SyncRunSummary[]
  }
  error?: string
}

interface SyncApiResponse {
  ok: boolean
  durationMs?: number
  runs?: SyncRunSummary[]
  totals?: {
    rawCount: number
    filteredCount: number
    upsertedCount: number
    expiredCount: number
    countsByCategory?: Record<ContentCategory, number>
  }
  error?: string
}

interface LegacyEventItem {
  id: string
  title: string
  city?: string
  source?: string
  startDate?: string
  locationName?: string
  address?: string
  url?: string
  coordinates?: { lat: number; lng: number }
  coords?: [number, number]
}

interface LegacyEventsResponse {
  events?: LegacyEventItem[]
  total?: number
  sources?: {
    karoCount?: number
    lahellaCount?: number
    linkedEventsCount?: number
    byEndpoint?: Record<string, number>
    byCity?: Record<string, number>
  }
}

const QUICK_SEARCH_TERMS = ['lapset', 'kirjasto', 'muskari', 'leikkipuisto'] as const

const SOURCE_LABELS: Record<FeedSourceId, string> = {
  'linked-events': 'Linked Events',
  lahella: 'Lähellä.fi',
  seurakunnat: 'Seurakunnat',
  'karo-eventpulse': 'Karo EventPulse',
  'kauniainen-web': 'Kauniainen Web',
}

const CATEGORY_LABELS: Record<ContentCategory, string> = {
  'perhe-ja-harrastus': 'Perhe & harrastus',
  'tuki-ja-mielenterveys': 'Tuki & mielenterveys',
}

function ContentCategoryBadge({ category }: { category: ContentCategory }) {
  if (category === 'tuki-ja-mielenterveys') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-indigo-300 bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-950">
        <HeartHandshake className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
        Tuki &amp; mielenterveys
      </span>
    )
  }
  return (
    <span className="inline-flex items-center rounded-full border border-[#9E4B16]/30 bg-[#9E4B16]/10 px-2.5 py-0.5 text-xs font-semibold text-[#7c3910]">
      Perhe &amp; harrastus
    </span>
  )
}

function ClassificationMethodBadge({ method }: { method: ClassificationMethod }) {
  if (method === 'genai') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-fuchsia-300 bg-fuchsia-100 px-2 py-0.5 text-[11px] font-semibold text-fuchsia-950">
        <Sparkles className="h-3 w-3 shrink-0" strokeWidth={2} />
        GenAI
      </span>
    )
  }
  if (method === 'deterministic-fallback') {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
        fallback
      </span>
    )
  }
  return (
    <span className="inline-flex items-center rounded-full border border-stone-300 bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700">
      deterministinen
    </span>
  )
}

function formatDateTimeFi(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('fi-FI', {
    weekday: 'short',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Helsinki',
  })
}

function formatDateFi(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleDateString('fi-FI', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    timeZone: 'Europe/Helsinki',
  })
}

function normalizeMatchTitle(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function toHelsinkiDateKey(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Helsinki',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

function extractLegacyCoords(
  evt: LegacyEventItem,
): { lat: number; lon: number } | null {
  if (
    evt.coordinates &&
    Number.isFinite(evt.coordinates.lat) &&
    Number.isFinite(evt.coordinates.lng)
  ) {
    return { lat: evt.coordinates.lat, lon: evt.coordinates.lng }
  }
  if (
    Array.isArray(evt.coords) &&
    evt.coords.length >= 2 &&
    Number.isFinite(evt.coords[0]) &&
    Number.isFinite(evt.coords[1])
  ) {
    return { lat: evt.coords[0], lon: evt.coords[1] }
  }
  return null
}

function buildLahellaPublicUrl(sourceId: string): string {
  return `https://www.lahella.fi/fi-FI/activities/${encodeURIComponent(sourceId.trim())}/`
}

function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const earthRadiusM = 6_371_000
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return Math.round(earthRadiusM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)))
}

function GeoConfidenceBadge({ confidence }: { confidence: GeoConfidence }) {
  if (confidence === 'exact') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
        exact
      </span>
    )
  }
  if (confidence === 'municipality-fallback') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
        municipality-fallback
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-900">
      <XCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
      unverified
    </span>
  )
}

function SyncStatusBadge({ status }: { status: SyncRunSummary['status'] }) {
  if (status === 'ok') {
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-300 bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900">
        ok
      </span>
    )
  }
  if (status === 'partial') {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
        partial
      </span>
    )
  }
  return (
    <span className="inline-flex items-center rounded-full border border-rose-300 bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-900">
      error
    </span>
  )
}

function SourceBadge({ source }: { source: FeedSourceId }) {
  const styles =
    source === 'linked-events'
      ? 'border-sky-300 bg-sky-100 text-sky-900'
      : source === 'lahella'
        ? 'border-violet-300 bg-violet-100 text-violet-900'
        : source === 'seurakunnat'
          ? 'border-teal-300 bg-teal-100 text-teal-900'
          : 'border-stone-300 bg-stone-100 text-stone-800'

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${styles}`}
    >
      {source}
    </span>
  )
}

export default function AntigravityComparisonView() {
  const [activeTab, setActiveTab] = useState<'events' | 'compare'>('events')

  // Filters
  const [searchInput, setSearchInput] = useState('')
  const [appliedQuery, setAppliedQuery] = useState('')
  const [municipality, setMunicipality] = useState('all')
  const [ageGroup, setAgeGroup] = useState('')
  const [sourceFilter, setSourceFilter] = useState<'' | FeedSourceId>('')
  const [categoryFilter, setCategoryFilter] = useState<'' | ContentCategory>('')
  const [onlyFree, setOnlyFree] = useState(false)

  // Data state
  const [data, setData] = useState<EventsApiResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Sync state
  const [syncing, setSyncing] = useState(false)
  const [syncBanner, setSyncBanner] = useState<{
    kind: 'success' | 'error'
    text: string
  } | null>(null)

  // Legacy comparison state (loaded on demand only)
  const [legacyData, setLegacyData] = useState<LegacyEventsResponse | null>(null)
  const [legacyLoading, setLegacyLoading] = useState(false)
  const [legacyError, setLegacyError] = useState<string | null>(null)
  const [copiedReport, setCopiedReport] = useState(false)
  const copyTimeoutRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current)
      }
    }
  }, [])

  const fetchV2Events = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const params = new URLSearchParams()
      if (appliedQuery.trim()) params.set('q', appliedQuery.trim())
      if (municipality !== 'all') params.set('municipality', municipality)
      if (ageGroup) params.set('ageGroup', ageGroup)
      if (sourceFilter) params.set('source', sourceFilter)
      if (categoryFilter) params.set('category', categoryFilter)
      if (onlyFree) params.set('isFree', 'true')
      params.set('limit', '350')

      const res = await fetch(
        `/api/akocoreproto-antigravity/events?${params.toString()}`,
        { cache: 'no-store' },
      )
      const json = (await res.json()) as EventsApiResponse
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`)
      }
      setData(json)
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? error.message
          : 'Tapahtumien haku epäonnistui.',
      )
    } finally {
      setLoading(false)
    }
  }, [appliedQuery, municipality, ageGroup, sourceFilter, categoryFilter, onlyFree])

  useEffect(() => {
    void fetchV2Events()
  }, [fetchV2Events])

  const handleSyncNow = async () => {
    setSyncing(true)
    setSyncBanner(null)
    try {
      const res = await fetch('/api/akocoreproto-antigravity/feeds/sync', {
        method: 'POST',
        cache: 'no-store',
      })
      const json = (await res.json()) as SyncApiResponse
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`)
      }
      const upserted = json.totals?.upsertedCount ?? 0
      const expired = json.totals?.expiredCount ?? 0
      const seconds = ((json.durationMs ?? 0) / 1000).toFixed(1)
      setSyncBanner({
        kind: 'success',
        text: `Synkronointi valmis (${seconds} s): ${upserted} tapahtumaa tallennettu, ${expired} vanhentunutta merkitty epäaktiiviseksi.`,
      })
      await fetchV2Events()
    } catch (error) {
      setSyncBanner({
        kind: 'error',
        text:
          error instanceof Error
            ? `Synkronointi epäonnistui: ${error.message}`
            : 'Synkronointi epäonnistui.',
      })
    } finally {
      setSyncing(false)
    }
  }

  const fetchLegacyComparison = useCallback(async () => {
    setLegacyLoading(true)
    setLegacyError(null)
    try {
      const res = await fetch('/api/events', { cache: 'no-store' })
      const json = (await res.json()) as LegacyEventsResponse
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`)
      }
      setLegacyData(json)
    } catch (error) {
      setLegacyError(
        error instanceof Error
          ? error.message
          : 'Vanhan /api/events-syötteen haku epäonnistui.',
      )
    } finally {
      setLegacyLoading(false)
    }
  }, [])

  const openCompareTab = () => {
    setActiveTab('compare')
    if (!legacyData && !legacyLoading) {
      void fetchLegacyComparison()
    }
  }

  const handleSearchSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setAppliedQuery(searchInput.trim())
  }

  const resetAllFilters = () => {
    setSearchInput('')
    setAppliedQuery('')
    setMunicipality('all')
    setAgeGroup('')
    setSourceFilter('')
    setCategoryFilter('')
    setOnlyFree(false)
  }

  const hasActiveFilters = Boolean(
    appliedQuery ||
      municipality !== 'all' ||
      ageGroup ||
      sourceFilter ||
      categoryFilter ||
      onlyFree,
  )

  const geoStats = useMemo(() => {
    const counts: Record<GeoConfidence, number> = {
      exact: 0,
      'municipality-fallback': 0,
      unverified: 0,
    }
    for (const evt of data?.events ?? []) {
      counts[evt.venue.geoConfidence] += 1
    }
    return counts
  }, [data])

  const syncRunBySource = useMemo(() => {
    const map = new Map<FeedSourceId, SyncRunSummary>()
    for (const run of data?.syncMeta.latestRuns ?? []) {
      map.set(run.source, run)
    }
    return map
  }, [data])

  const diffSummary = useMemo(() => {
    if (!data || !legacyData?.events) return null
    const v2Events = data.events
    const legacyEvents = legacyData.events

    const v2Keys = new Set(v2Events.map((e) => normalizeMatchTitle(e.title)))
    const legacyKeys = new Set(
      legacyEvents.map((e) => normalizeMatchTitle(e.title)),
    )

    const onlyInV2 = v2Events.filter(
      (e) => !legacyKeys.has(normalizeMatchTitle(e.title)),
    )
    const onlyInLegacy = legacyEvents.filter(
      (e) => !v2Keys.has(normalizeMatchTitle(e.title)),
    )
    const sharedCount = v2Events.length - onlyInV2.length

    return {
      sharedCount,
      onlyInV2,
      onlyInLegacy,
    }
  }, [data, legacyData])

  const karoCoordComparison = useMemo(() => {
    if (!data || !legacyData?.events) return null
    const karoEvents = legacyData.events.filter(
      (evt) => evt.source === 'karo-eventpulse-feed',
    )
    const seurakunnatEvents = data.events.filter(
      (evt) => evt.source === 'seurakunnat',
    )

    const nowMs = Date.now()
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000

    const rows = karoEvents.map((karo) => {
      const karoTitle = normalizeMatchTitle(karo.title)
      const karoDateKey = toHelsinkiDateKey(karo.startDate)
      const karoCoords = extractLegacyCoords(karo)

      // 1. Exact URL match
      let matched =
        (karo.url &&
          seurakunnatEvents.find(
            (e) => e.url && e.url.trim() === karo.url?.trim(),
          )) ||
        undefined
      let matchKind: 'exact-1to1' | 'series-match' | 'beyond-7d-window' | 'missing' =
        'missing'

      if (matched) {
        matchKind = 'exact-1to1'
      } else {
        // 2. Normalized title + same date
        matched = seurakunnatEvents.find(
          (e) =>
            normalizeMatchTitle(e.title) === karoTitle &&
            toHelsinkiDateKey(e.startTime) === karoDateKey,
        )
        if (matched) {
          matchKind = 'exact-1to1'
        } else {
          // 3. Same normalized title (e.g. recurring series within 7d window vs later occurrence)
          const seriesCandidate = seurakunnatEvents.find(
            (e) => normalizeMatchTitle(e.title) === karoTitle,
          )
          const karoStartMs = karo.startDate ? Date.parse(karo.startDate) : Number.NaN
          if (seriesCandidate) {
            matched = seriesCandidate
            matchKind = 'series-match'
          } else if (
            Number.isFinite(karoStartMs) &&
            karoStartMs > nowMs + sevenDaysMs
          ) {
            matchKind = 'beyond-7d-window'
          }
        }
      }

      const v2Coords =
        matched &&
        matched.venue.lat !== null &&
        matched.venue.lon !== null
          ? { lat: matched.venue.lat, lon: matched.venue.lon }
          : null

      const distanceMeters =
        karoCoords && v2Coords
          ? haversineMeters(
              v2Coords.lat,
              v2Coords.lon,
              karoCoords.lat,
              karoCoords.lon,
            )
          : null

      return {
        karo,
        matched: matched ?? null,
        matchKind,
        karoCoords,
        v2Coords,
        distanceMeters,
      }
    })

    const exactMatches = rows.filter((r) => r.matchKind === 'exact-1to1').length
    const seriesMatches = rows.filter((r) => r.matchKind === 'series-match').length
    const withDistance = rows.filter((r) => r.distanceMeters !== null)
    const maxDistanceMeters =
      withDistance.length > 0
        ? Math.max(...withDistance.map((r) => r.distanceMeters as number))
        : null

    return {
      rows,
      totalKaro: karoEvents.length,
      exactMatches,
      seriesMatches,
      maxDistanceMeters,
    }
  }, [data, legacyData])

  const buildComparisonMarkdown = useCallback((): string => {
    if (!data || !legacyData || !diffSummary) return ''

    const filterParts: string[] = []
    if (appliedQuery) filterParts.push(`q="${appliedQuery}"`)
    if (municipality !== 'all') filterParts.push(`kunta=${municipality}`)
    if (ageGroup) filterParts.push(`ikäryhmä="${ageGroup}"`)
    if (sourceFilter) filterParts.push(`lähde=${sourceFilter}`)
    if (categoryFilter) filterParts.push(`kategoria=${categoryFilter}`)
    if (onlyFree) filterParts.push('isFree=true')

    const legacyTotal = legacyData.total ?? legacyData.events?.length ?? 0
    const lines: string[] = [
      '# Rinnakkaisvertailu: Postgres v2 vs. vanha /api/events',
      '',
      `- **Aikaleima:** ${formatDateTimeFi(new Date().toISOString())}`,
      `- **Aktiiviset suodattimet (v2):** ${filterParts.length > 0 ? filterParts.join(', ') : 'Ei aktiivisia suodattimia'}`,
      `- **Viimeisin synkronointi (v2):** ${formatDateTimeFi(data.syncMeta.lastSyncedAt)}`,
      '',
      '## Yhteenveto lähteittäin',
      '',
      '| Mittari | Uusi Postgres v2 | Vanha `/api/events` |',
      '| :--- | ---: | ---: |',
      `| Yhteensä | ${data.total} | ${legacyTotal} |`,
      `| Linked Events | ${data.countsBySource['linked-events']} | ${legacyData.sources?.linkedEventsCount ?? 0} |`,
      `| Lähellä.fi | ${data.countsBySource.lahella} | ${legacyData.sources?.lahellaCount ?? 0} |`,
      `| Seurakunnat (v2) | ${data.countsBySource.seurakunnat ?? 0} | 0 |`,
      `| EventPulse (Karo) | 0 | ${legacyData.sources?.karoCount ?? 0} |`,
      `| Geo exact (v2) | ${geoStats.exact} / ${data.total} | — |`,
      `| Geo municipality-fallback (v2) | ${geoStats['municipality-fallback']} | — |`,
      `| Geo unverified (v2) | ${geoStats.unverified} | — |`,
      '',
      '## Kuntakohtainen vertailu',
      '',
      '| Kunta | Postgres v2 | Vanha `/api/events` |',
      '| :--- | ---: | ---: |',
      ...PKS_CITIES.map(
        (city) =>
          `| ${city} | ${data.countsByMunicipality[city] ?? 0} | ${legacyData.sources?.byCity?.[city] ?? 0} |`,
      ),
      '',
      '## Eroanalyysi (otsikkopohjainen)',
      '',
      `- **Yhteiset otsikot:** ${diffSummary.sharedCount}`,
      `- **Vain uudessa Postgres v2:ssa:** ${diffSummary.onlyInV2.length}`,
      `- **Vain vanhassa \`/api/events\`:ssä:** ${diffSummary.onlyInLegacy.length}`,
      '',
      `### Vain uudessa Postgres v2:ssa (${diffSummary.onlyInV2.length} kpl)`,
      '',
      ...(diffSummary.onlyInV2.length === 0
        ? ['_Ei vain v2:ssa esiintyviä tapahtumia._']
        : diffSummary.onlyInV2.map(
            (evt) =>
              `- **${evt.title}** | lähde: ${evt.source === 'lahella' ? `Lähde: Lähellä.fi (${buildLahellaPublicUrl(evt.sourceId)})` : evt.source} | kunta: ${evt.venue.municipality ?? '—'} | geo: ${evt.venue.geoConfidence} | alku: ${formatDateTimeFi(evt.startTime)} | id: \`${evt.id}\``,
          )),
      '',
      `### Vain vanhassa /api/events:ssä (${diffSummary.onlyInLegacy.length} kpl)`,
      '',
      ...(diffSummary.onlyInLegacy.length === 0
        ? ['_Ei vain vanhassa /api/events-syötteessä esiintyviä tapahtumia._']
        : diffSummary.onlyInLegacy.map(
            (evt) =>
              `- **${evt.title}** | lähde: ${evt.source ?? 'legacy'} | kunta: ${evt.city ?? '—'} | alku: ${formatDateTimeFi(evt.startDate)} | id: \`${evt.id}\``,
          )),
      '',
      ...(karoCoordComparison && karoCoordComparison.totalKaro > 0
        ? [
            `## 1:1 Koordinaattivertailu: Seurakunnat v2 vs. Karon EventPulse (${karoCoordComparison.totalKaro} kpl)`,
            '',
            `- **1:1 osumat:** ${karoCoordComparison.exactMatches} | **Sarjaosumat (eri pvm):** ${karoCoordComparison.seriesMatches} | **Suurin koordinaattiero:** ${karoCoordComparison.maxDistanceMeters !== null ? `${karoCoordComparison.maxDistanceMeters} m` : '—'}`,
            '',
            '| Tapahtuma | Pvm | Tila | Paikka (v2 vs. Karo) | Koordinaatit v2 | Koordinaatit Karo | Ero (m) |',
            '| :--- | :--- | :--- | :--- | :--- | :--- | ---: |',
            ...karoCoordComparison.rows.map((r) => {
              const v2CoordStr = r.v2Coords
                ? `${r.v2Coords.lat.toFixed(5)}, ${r.v2Coords.lon.toFixed(5)}`
                : '—'
              const karoCoordStr = r.karoCoords
                ? `${r.karoCoords.lat.toFixed(5)}, ${r.karoCoords.lon.toFixed(5)}`
                : '—'
              const placeStr = `${r.matched?.venue.name ?? '—'} vs. ${r.karo.locationName ?? '—'}`
              return `| ${r.karo.title} | ${formatDateFi(r.karo.startDate)} | ${r.matchKind} | ${placeStr} | ${v2CoordStr} | ${karoCoordStr} | ${r.distanceMeters !== null ? `${r.distanceMeters} m` : '—'} |`
            }),
            '',
          ]
        : []),
    ]

    return lines.join('\n')
  }, [
    ageGroup,
    appliedQuery,
    categoryFilter,
    data,
    diffSummary,
    geoStats,
    karoCoordComparison,
    legacyData,
    municipality,
    onlyFree,
    sourceFilter,
  ])

  const handleCopyReport = async () => {
    const report = buildComparisonMarkdown()
    if (!report) return

    let copied = false
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(report)
        copied = true
      } catch {
        copied = false
      }
    }

    if (!copied && typeof document !== 'undefined') {
      const textarea = document.createElement('textarea')
      textarea.value = report
      textarea.setAttribute('readonly', '')
      textarea.style.position = 'fixed'
      textarea.style.top = '-9999px'
      textarea.style.left = '-9999px'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      try {
        copied = document.execCommand('copy')
      } finally {
        document.body.removeChild(textarea)
      }
    }

    if (copied) {
      setCopiedReport(true)
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current)
      }
      copyTimeoutRef.current = window.setTimeout(() => {
        setCopiedReport(false)
        copyTimeoutRef.current = null
      }, 2000)
    }
  }

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto min-h-screen w-full max-w-6xl px-4 py-6 text-[#2E211B] sm:px-6 lg:px-8"
    >
      {/* Yläpalkki */}
      <header className="rounded-2xl border border-stone-300 bg-[#F7F6F3] p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#9E4B16]/30 bg-[#9E4B16]/10 px-3 py-0.5 text-xs font-semibold text-[#9E4B16]">
                <Database className="h-3.5 w-3.5" strokeWidth={2} />
                akocoreproto-antigravity · PostgreSQL
              </span>
              {data?.syncMeta.lastSyncedAt && (
                <span className="text-xs text-stone-600">
                  Viimeisin ajo: {formatDateTimeFi(data.syncMeta.lastSyncedAt)}
                </span>
              )}
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#2E211B] sm:text-3xl">
              Tapahtumatietokerros &amp; Geo-laadun vertailu
            </h1>
            <p className="mt-1 max-w-3xl text-sm text-stone-700">
              Lukee aktiiviset PKS-tapahtumat suoraan eristetystä{' '}
              <code className="rounded bg-stone-200 px-1.5 py-0.5 text-xs">
                junailijat_antigravity
              </code>{' '}
              -kannasta (<code className="text-xs">ag_venues</code>,{' '}
              <code className="text-xs">ag_events</code>,{' '}
              <code className="text-xs">ag_sync_runs</code>) deterministisellä
              paikkatietovalidoinnilla.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSyncNow}
              disabled={syncing}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#9E4B16] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#823c10] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B16] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`}
                strokeWidth={2}
              />
              {syncing ? 'Synkronoidaan…' : 'Synkronoi nyt'}
            </button>

            <a
              href="/api/akocoreproto-antigravity/events"
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-[#2E211B] transition hover:bg-stone-100 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B16]"
            >
              <FileJson className="h-4 w-4 text-stone-600" strokeWidth={2} />
              JSON
              <ExternalLink className="h-3.5 w-3.5 text-stone-500" strokeWidth={2} />
            </a>

            <a
              href="/api/akocoreproto-antigravity/events/feed.jsonld"
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-[#2E211B] transition hover:bg-stone-100 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B16]"
            >
              <Code2 className="h-4 w-4 text-stone-600" strokeWidth={2} />
              JSON-LD
              <ExternalLink className="h-3.5 w-3.5 text-stone-500" strokeWidth={2} />
            </a>

            <Link
              href="/akocoreproto-antigravity/tuki"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#2E211B] bg-[#2E211B] px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-[#46332a] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B16]"
            >
              <ShieldCheck className="h-4 w-4" strokeWidth={2} />
              Ylläpito &amp; tuki
            </Link>
          </div>
        </div>

        {syncBanner && (
          <div
            role="status"
            className={`mt-4 rounded-xl border px-4 py-3 text-sm font-medium ${
              syncBanner.kind === 'success'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-rose-300 bg-rose-50 text-rose-900'
            }`}
          >
            {syncBanner.text}
          </div>
        )}

        {/* Synkronointitila lähteittäin (ag_sync_runs) */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(['linked-events', 'lahella', 'seurakunnat'] as const).map((sourceId) => {
            const run = syncRunBySource.get(sourceId)
            return (
              <div
                key={sourceId}
                className="rounded-xl border border-stone-200 bg-white p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#2E211B]">
                    {SOURCE_LABELS[sourceId]}
                  </span>
                  {run ? (
                    <SyncStatusBadge status={run.status} />
                  ) : (
                    <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600">
                      ei ajettu
                    </span>
                  )}
                </div>
                {run ? (
                  <dl className="mt-2 grid grid-cols-3 gap-2 text-xs text-stone-700">
                    <div>
                      <dt className="text-stone-500">Raakadata</dt>
                      <dd className="font-semibold text-[#2E211B]">{run.rawCount}</dd>
                    </div>
                    <div>
                      <dt className="text-stone-500">Tulevat</dt>
                      <dd className="font-semibold text-[#2E211B]">
                        {run.filteredCount}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-stone-500">Kesto</dt>
                      <dd className="font-semibold text-[#2E211B]">
                        {(run.durationMs / 1000).toFixed(1)} s
                      </dd>
                    </div>
                    <div className="col-span-3 border-t border-stone-100 pt-1.5 text-[11px] text-stone-600">
                      <dt className="sr-only">Synkronoitu</dt>
                      <dd>
                        {formatDateTimeFi(run.fetchedAt)}
                        {run.error && (
                          <span className="ml-2 font-medium text-amber-800">
                            ({run.error})
                          </span>
                        )}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="mt-2 text-xs text-stone-500">
                    Paina &ldquo;Synkronoi nyt&rdquo; alustaaksesi syötteen.
                  </p>
                )}
              </div>
            )
          })}

          {/* Geo-laadun koonti */}
          <div className="rounded-xl border border-stone-200 bg-white p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#2E211B]">
                Geo-luottamus (suodatetut)
              </span>
              <span className="text-xs font-semibold text-stone-600">
                {data?.total ?? 0} kpl
              </span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900">
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
                exact: {geoStats.exact}
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900">
                <AlertTriangle className="h-3.5 w-3.5" strokeWidth={2} />
                fallback: {geoStats['municipality-fallback']}
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-900">
                <XCircle className="h-3.5 w-3.5" strokeWidth={2} />
                unverified: {geoStats.unverified}
              </span>
            </div>
            <p className="mt-2 text-[11px] text-stone-600">
              Väärän kunnan tai PKS:n ulkopuoliset koordinaatit hylätään
              automaattisesti (<code className="text-[11px]">unverified</code>).
            </p>
          </div>
        </div>
      </header>

      {/* Välilehdet: Tapahtumat vs. Rinnakkaisvertailu */}
      <div
        role="tablist"
        aria-label="Näkymän valinta"
        className="mt-5 flex flex-wrap items-center gap-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'events'}
          onClick={() => setActiveTab('events')}
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B16] ${
            activeTab === 'events'
              ? 'border-[#2E211B] bg-[#2E211B] text-white'
              : 'border-[#7E7A70] bg-white text-[#2E211B] hover:bg-stone-100'
          }`}
        >
          <MapPin aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
          Tapahtumat &amp; Geo-laatu ({data?.total ?? 0})
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'compare'}
          onClick={openCompareTab}
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B16] ${
            activeTab === 'compare'
              ? 'border-[#2E211B] bg-[#2E211B] text-white'
              : 'border-[#7E7A70] bg-white text-[#2E211B] hover:bg-stone-100'
          }`}
        >
          <GitCompare aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
          Vertaa vanhaan /api/events-syötteeseen
        </button>
      </div>

      {/* Välilehti 1: Haku + Tapahtumat */}
      {activeTab === 'events' && (
        <section className="mt-4 space-y-4">
          {/* Haku- ja suodatinpalkki */}
          <div className="rounded-2xl border border-stone-300 bg-white p-4 shadow-xs">
            <form
              onSubmit={handleSearchSubmit}
              className="flex flex-wrap items-center gap-2"
            >
              <div className="relative min-w-[220px] flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-500"
                  strokeWidth={2}
                />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Vapaatekstihaku (suomen FTS): esim. muskari, kirjasto, lapset…"
                  aria-label="Vapaatekstihaku tapahtumista"
                  className="min-h-11 w-full rounded-xl border border-[#7E7A70] bg-[#F7F6F3] py-2 pr-3 pl-9 text-sm text-[#2E211B] placeholder:text-[#574941] focus:border-[#9E4B16] focus:bg-white"
                />
              </div>
              <button
                type="submit"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#2E211B] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#46332a] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B16]"
              >
                <Search className="h-4 w-4" strokeWidth={2} />
                Hae
              </button>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B16]"
                >
                  <X className="h-4 w-4" strokeWidth={2} />
                  Tyhjennä
                </button>
              )}
            </form>

            {/* Pikahakusanat */}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-stone-500">Pikahaut:</span>
              {QUICK_SEARCH_TERMS.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => {
                    setSearchInput(term)
                    setAppliedQuery(term)
                  }}
                  className={`rounded-full border px-2.5 py-1 font-medium transition ${
                    appliedQuery === term
                      ? 'border-[#9E4B16] bg-[#9E4B16] text-white'
                      : 'border-stone-300 bg-[#F7F6F3] text-[#2E211B] hover:bg-stone-200'
                  }`}
                >
                  {term}
                </button>
              ))}
            </div>

            {/* Suodattimet */}
            <div className="mt-3.5 grid grid-cols-1 gap-3 border-t border-stone-200 pt-3.5 sm:grid-cols-2 lg:grid-cols-5">
              <label className="flex flex-col gap-1 text-xs font-medium text-stone-700">
                <span className="inline-flex items-center gap-1">
                  <HeartHandshake className="h-3.5 w-3.5" strokeWidth={2} />
                  Kategoria
                </span>
                <select
                  value={categoryFilter}
                  onChange={(e) =>
                    setCategoryFilter(e.target.value as '' | ContentCategory)
                  }
                  className="min-h-11 rounded-xl border border-[#7E7A70] bg-[#F7F6F3] px-3 text-sm text-[#2E211B] focus:border-[#9E4B16] focus:bg-white"
                >
                  <option value="">Kaikki kategoriat</option>
                  <option value="perhe-ja-harrastus">
                    {CATEGORY_LABELS['perhe-ja-harrastus']}
                  </option>
                  <option value="tuki-ja-mielenterveys">
                    {CATEGORY_LABELS['tuki-ja-mielenterveys']}
                  </option>
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs font-medium text-stone-700">
                <span className="inline-flex items-center gap-1">
                  <Filter className="h-3.5 w-3.5" strokeWidth={2} />
                  Kunta
                </span>
                <select
                  value={municipality}
                  onChange={(e) => setMunicipality(e.target.value)}
                  className="min-h-11 rounded-xl border border-[#7E7A70] bg-[#F7F6F3] px-3 text-sm text-[#2E211B] focus:border-[#9E4B16] focus:bg-white"
                >
                  <option value="all">Kaikki PKS-kunnat</option>
                  {PKS_CITIES.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs font-medium text-stone-700">
                Ikäryhmä
                <select
                  value={ageGroup}
                  onChange={(e) => setAgeGroup(e.target.value)}
                  className="min-h-11 rounded-xl border border-[#7E7A70] bg-[#F7F6F3] px-3 text-sm text-[#2E211B] focus:border-[#9E4B16] focus:bg-white"
                >
                  <option value="">Kaikki ikäryhmät</option>
                  {CANONICAL_AGE_FILTERS.map((label) => (
                    <option key={label} value={label}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs font-medium text-stone-700">
                Lähde
                <select
                  value={sourceFilter}
                  onChange={(e) =>
                    setSourceFilter(e.target.value as '' | FeedSourceId)
                  }
                  className="min-h-11 rounded-xl border border-[#7E7A70] bg-[#F7F6F3] px-3 text-sm text-[#2E211B] focus:border-[#9E4B16] focus:bg-white"
                >
                  <option value="">Kaikki lähteet</option>
                  <option value="linked-events">Linked Events</option>
                  <option value="lahella">Lähellä.fi</option>
                  <option value="seurakunnat">Seurakunnat</option>
                </select>
              </label>

              <div className="flex items-end">
                <label className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl border border-stone-300 bg-[#F7F6F3] px-3.5 text-sm font-medium text-[#2E211B] hover:bg-stone-100">
                  <input
                    type="checkbox"
                    checked={onlyFree}
                    onChange={(e) => setOnlyFree(e.target.checked)}
                    className="h-4 w-4 accent-[#9E4B16]"
                  />
                  Vain maksuttomat
                </label>
              </div>
            </div>

            {/* Osumajakauma */}
            {data && (
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-stone-100 pt-2.5 text-xs text-stone-600">
                <span className="font-semibold text-[#2E211B]">
                  Näytetään {data.total} tapahtumaa
                </span>
                {data.countsByCategory && (
                  <>
                    <span>
                      Perhe &amp; harrastus:{' '}
                      <strong>{data.countsByCategory['perhe-ja-harrastus']}</strong>
                    </span>
                    <span>
                      Tuki &amp; mielenterveys:{' '}
                      <strong>
                        {data.countsByCategory['tuki-ja-mielenterveys']}
                      </strong>
                    </span>
                  </>
                )}
                <span>
                  Linked Events: <strong>{data.countsBySource['linked-events']}</strong>
                </span>
                <span>
                  Lähellä.fi: <strong>{data.countsBySource.lahella}</strong>
                </span>
                <span>
                  Seurakunnat: <strong>{data.countsBySource.seurakunnat ?? 0}</strong>
                </span>
                {Object.entries(data.countsByMunicipality).map(([city, count]) => (
                  <span key={city}>
                    {city}: <strong>{count}</strong>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Virhe / lataus / tyhjä tila */}
          {loadError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900"
            >
              Virhe tapahtumia haettaessa: {loadError}
            </div>
          )}

          {loading ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-600">
              Haetaan tapahtumia PostgreSQL-kannasta…
            </div>
          ) : (data?.events.length ?? 0) === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center">
              <p className="text-base font-semibold text-[#2E211B]">
                Ei osumia valituilla suodattimilla.
              </p>
              <p className="mt-1 text-sm text-stone-600">
                Kokeile toista hakusanaa, tyhjennä suodattimet tai aja
                &ldquo;Synkronoi nyt&rdquo;.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5">
              {data?.events.map((evt) => (
                <article
                  key={evt.id}
                  className="rounded-2xl border border-stone-300 bg-white p-4 shadow-xs transition hover:border-stone-400"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <ContentCategoryBadge category={evt.contentCategory} />
                        <ClassificationMethodBadge
                          method={evt.classificationMethod}
                        />
                        <SourceBadge source={evt.source} />
                        <GeoConfidenceBadge confidence={evt.venue.geoConfidence} />
                        {evt.isFree === true && (
                          <span className="rounded-full border border-teal-300 bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-900">
                            Maksuton
                          </span>
                        )}
                        {evt.isFree === false && (
                          <span className="rounded-full border border-stone-300 bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-800">
                            {evt.priceText || 'Maksullinen'}
                          </span>
                        )}
                        <span className="rounded-full border border-stone-200 bg-[#F7F6F3] px-2.5 py-0.5 text-xs text-stone-700">
                          {evt.ageGroup}
                        </span>
                      </div>

                      <h2 className="mt-2 text-lg font-bold text-[#2E211B] break-words">
                        {evt.url || evt.source === 'lahella' ? (
                          <a
                            href={
                              evt.url ||
                              buildLahellaPublicUrl(evt.sourceId)
                            }
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-baseline gap-1.5 underline decoration-stone-300 underline-offset-4 hover:text-[#9E4B16] hover:decoration-[#9E4B16]"
                          >
                            {evt.title}
                            <ExternalLink
                              className="h-3.5 w-3.5 shrink-0"
                              strokeWidth={2}
                            />
                          </a>
                        ) : (
                          evt.title
                        )}
                      </h2>

                      {evt.description && (
                        <p className="mt-1 line-clamp-2 text-sm text-stone-700">
                          {evt.description}
                        </p>
                      )}

                      {evt.source === 'lahella' && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-700">
                          <span className="font-semibold text-violet-950">
                            Lähde: Lähellä.fi
                          </span>
                          <a
                            href={buildLahellaPublicUrl(evt.sourceId)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-violet-900 underline decoration-violet-300 underline-offset-2 hover:text-[#9E4B16] hover:decoration-[#9E4B16]"
                          >
                            Avaa ilmoitus Lähellä.fi-palvelussa
                            <ExternalLink className="h-3 w-3 shrink-0" strokeWidth={2} />
                          </a>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Aika + Paikkatieto */}
                  <div className="mt-3 grid grid-cols-1 gap-3 border-t border-stone-100 pt-3 text-sm md:grid-cols-2">
                    <div className="space-y-1">
                      <div className="flex items-start gap-2 text-stone-800">
                        <Calendar
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#9E4B16]"
                          strokeWidth={2}
                        />
                        <div className="min-w-0">
                          <div className="font-medium">
                            {formatDateTimeFi(evt.startTime)}
                            {evt.endTime && (
                              <span className="font-normal text-stone-600">
                                {' '}
                                – {formatDateTimeFi(evt.endTime)}
                              </span>
                            )}
                          </div>
                          {evt.recurrenceEnd && (
                            <div className="mt-1 inline-flex items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-900">
                              <Repeat className="h-3.5 w-3.5" strokeWidth={2} />
                              Toistuu asti: {formatDateFi(evt.recurrenceEnd)}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="pl-6 text-[11px] text-stone-500">
                        ID: <code>{evt.id}</code>
                      </div>
                      {evt.classificationReason && (
                        <div className="ml-6 rounded-lg border border-stone-200 bg-[#F7F6F3] px-2.5 py-1.5 text-xs text-stone-700">
                          <span className="font-semibold text-[#2E211B]">
                            Luokitteluperustelu:
                          </span>{' '}
                          {evt.classificationReason}
                          {evt.classificationTags.length > 0 && (
                            <span className="ml-1.5 text-[11px] text-stone-500">
                              [{evt.classificationTags.join(', ')}]
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl border border-stone-200 bg-[#F7F6F3] p-2.5 text-xs">
                      <div className="flex items-start gap-2">
                        <MapPin
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#9E4B16]"
                          strokeWidth={2}
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="font-semibold text-[#2E211B]">
                            {evt.venue.name}
                          </div>
                          <div className="text-stone-700">
                            {evt.venue.streetAddress ? (
                              <>
                                {evt.venue.streetAddress}
                                {evt.venue.postalCode
                                  ? `, ${evt.venue.postalCode}`
                                  : ''}
                              </>
                            ) : (
                              <span className="italic text-stone-500">
                                Katuosoite puuttuu (ei arvattu)
                              </span>
                            )}
                            {evt.venue.municipality && (
                              <> · {evt.venue.municipality}</>
                            )}
                            {evt.venue.district && (
                              <span className="text-stone-500">
                                {' '}
                                ({evt.venue.district})
                              </span>
                            )}
                          </div>

                          {evt.venue.geoConfidence === 'unverified' ||
                          evt.venue.lat === null ||
                          evt.venue.lon === null ? (
                            <div className="font-semibold text-rose-800">
                              Koordinaatteja ei arvattu (puuttuu tai hylätty
                              PKS-/kuntavalidoinnissa)
                            </div>
                          ) : (
                            <div className="font-mono text-[11px] text-stone-700">
                              {evt.venue.lat.toFixed(5)},{' '}
                              {evt.venue.lon.toFixed(5)}
                              {evt.venue.geoConfidence ===
                                'municipality-fallback' && (
                                <span className="ml-1.5 font-sans text-amber-800">
                                  (kuntakeskipiste)
                                </span>
                              )}
                            </div>
                          )}

                          <div className="truncate font-mono text-[11px] text-[#574941]">
                            venueKey: {evt.venue.venueKey}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Välilehti 2: Rinnakkaisvertailu vanhaan /api/events-syötteeseen */}
      {activeTab === 'compare' && (
        <section className="mt-4 space-y-4">
          <div className="rounded-2xl border border-stone-300 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#2E211B]">
                  Rinnakkaisvertailu: Postgres v2 vs. vanha{' '}
                  <code className="text-sm">/api/events</code>
                </h2>
                <p className="mt-0.5 text-sm text-stone-600">
                  Vain-luku-vertailu nykyisen{' '}
                  <code>/api/akocoreproto-antigravity/events</code>-näkymän ja
                  vanhan <code>/api/events</code>-reitin välillä.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={fetchLegacyComparison}
                  disabled={legacyLoading}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-stone-300 bg-[#F7F6F3] px-4 py-2 text-sm font-semibold text-[#2E211B] hover:bg-stone-200 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B16] disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${legacyLoading ? 'animate-spin' : ''}`}
                    strokeWidth={2}
                  />
                  {legacyLoading
                    ? 'Haetaan /api/events…'
                    : 'Päivitä /api/events-vertailu'}
                </button>

                <button
                  type="button"
                  onClick={handleCopyReport}
                  disabled={!legacyData || !data || !diffSummary || legacyLoading}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B16] disabled:cursor-not-allowed disabled:opacity-50 ${
                    copiedReport
                      ? 'border-emerald-400 bg-emerald-100 text-emerald-900'
                      : 'border-stone-300 bg-white text-[#2E211B] hover:bg-stone-100'
                  }`}
                >
                  {copiedReport ? (
                    <>
                      <Check className="h-4 w-4" strokeWidth={2} />
                      Kopioitu!
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" strokeWidth={2} />
                      Kopioi tekstinä
                    </>
                  )}
                </button>
              </div>
            </div>

            {legacyError && (
              <div className="mt-4 rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900">
                Vanhan /api/events-reitin haku epäonnistui: {legacyError}
              </div>
            )}

            {legacyLoading && !legacyData && (
              <p className="mt-4 text-sm text-stone-600">
                Haetaan vanhaa <code>/api/events</code>-syötettä vertailuun…
              </p>
            )}

            {legacyData && data && (
              <div className="mt-5 space-y-5">
                {/* Lähdekohtainen rinnakkaisvertailu */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-[#9E4B16]/30 bg-[#F7F6F3] p-4">
                    <h3 className="text-sm font-bold text-[#9E4B16]">
                      Uusi Postgres v2 (/api/akocoreproto-antigravity/events)
                    </h3>
                    <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                      <div>
                        <dt className="text-xs text-stone-600">Yhteensä</dt>
                        <dd className="text-xl font-bold">{data.total}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-stone-600">Linked Events</dt>
                        <dd className="text-xl font-bold">
                          {data.countsBySource['linked-events']}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-stone-600">Lähellä.fi</dt>
                        <dd className="text-xl font-bold">
                          {data.countsBySource.lahella}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-stone-600">Seurakunnat</dt>
                        <dd className="text-xl font-bold text-teal-800">
                          {data.countsBySource.seurakunnat ?? 0}
                        </dd>
                      </div>
                      <div className="col-span-2">
                        <dt className="text-xs text-stone-600">Geo exact</dt>
                        <dd className="text-xl font-bold text-emerald-800">
                          {geoStats.exact} / {data.total}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="rounded-xl border border-stone-300 bg-stone-50 p-4">
                    <h3 className="text-sm font-bold text-stone-800">
                      Vanha /api/events (shellproto)
                    </h3>
                    <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                      <div>
                        <dt className="text-xs text-stone-600">Yhteensä</dt>
                        <dd className="text-xl font-bold">
                          {legacyData.total ?? legacyData.events?.length ?? 0}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-stone-600">Linked Events</dt>
                        <dd className="text-xl font-bold">
                          {legacyData.sources?.linkedEventsCount ?? 0}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-stone-600">Lähellä.fi</dt>
                        <dd className="text-xl font-bold">
                          {legacyData.sources?.lahellaCount ?? 0}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-stone-600">
                          EventPulse (Karo)
                        </dt>
                        <dd className="text-xl font-bold">
                          {legacyData.sources?.karoCount ?? 0}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>

                {/* Kuntakohtainen vertailutaulukko */}
                <div role="region" aria-label="Vieritettävä taulukko" tabIndex={0} className="overflow-x-auto rounded-xl border border-stone-200">
                  <table className="w-full text-left text-sm">
                    <caption className="sr-only">
                      Kuntakohtainen tapahtumamäärien vertailu
                    </caption>
                    <thead className="bg-[#F7F6F3] text-xs uppercase text-[#574941]">
                      <tr>
                        <th scope="col" className="px-4 py-2.5">Kunta</th>
                        <th scope="col" className="px-4 py-2.5 text-right">
                          akocoreproto-antigravity
                        </th>
                        <th scope="col" className="px-4 py-2.5 text-right">
                          Vanha /api/events
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200">
                      {PKS_CITIES.map((city) => (
                        <tr key={city}>
                          <td className="px-4 py-2 font-medium">{city}</td>
                          <td className="px-4 py-2 text-right font-mono">
                            {data.countsByMunicipality[city] ?? 0}
                          </td>
                          <td className="px-4 py-2 text-right font-mono">
                            {legacyData.sources?.byCity?.[city] ?? 0}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* 1:1 Koordinaattivertailu: Seurakunnat v2 vs. Karon EventPulse */}
                {karoCoordComparison && karoCoordComparison.totalKaro > 0 && (
                  <div className="rounded-xl border border-teal-300 bg-teal-50/30 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-teal-950">
                          1:1 Koordinaattivertailu: Seurakunnat (akocoreproto-antigravity) vs. Karon EventPulse (
                          {karoCoordComparison.totalKaro} kpl)
                        </h3>
                        <p className="mt-0.5 text-xs text-stone-700">
                          1:1 osumat:{' '}
                          <strong>{karoCoordComparison.exactMatches}</strong> ·
                          Sarjaosumat (eri pvm):{' '}
                          <strong>{karoCoordComparison.seriesMatches}</strong> ·
                          Suurin ero:{' '}
                          <strong>
                            {karoCoordComparison.maxDistanceMeters !== null
                              ? `${karoCoordComparison.maxDistanceMeters} m`
                              : '—'}
                          </strong>
                        </p>
                      </div>
                      <span className="text-[11px] text-stone-600">
                        KML-ikkuna: rullaava 7 vrk (myöhemmät joulukuun tapahtumat nousevat automaattisesti)
                      </span>
                    </div>

                    <div role="region" aria-label="Vieritettävä taulukko" tabIndex={0} className="mt-3 overflow-x-auto rounded-lg border border-stone-200 bg-white">
                      <table className="w-full text-left text-xs">
                        <caption className="sr-only">
                          Seurakunnat ja Karon EventPulse 1:1 koordinaattivertailu
                        </caption>
                        <thead className="bg-[#F7F6F3] uppercase text-[#574941]">
                          <tr>
                            <th scope="col" className="px-3 py-2">Tapahtuma &amp; pvm</th>
                            <th scope="col" className="px-3 py-2">Tila</th>
                            <th scope="col" className="px-3 py-2">
                              Paikka (akocoreproto-antigravity vs. Karo)
                            </th>
                            <th scope="col" className="px-3 py-2">
                              Koordinaatit (akocoreproto-antigravity / Karo)
                            </th>
                            <th scope="col" className="px-3 py-2 text-right">Ero (m)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-200">
                          {karoCoordComparison.rows.map((row) => {
                            const distColor =
                              row.distanceMeters === null
                                ? 'text-stone-500'
                                : row.distanceMeters <= 50
                                  ? 'font-semibold text-emerald-800'
                                  : row.distanceMeters <= 250
                                    ? 'font-semibold text-amber-800'
                                    : 'font-bold text-rose-800'

                            const statusBadge =
                              row.matchKind === 'exact-1to1'
                                ? 'border-emerald-300 bg-emerald-100 text-emerald-900'
                                : row.matchKind === 'series-match'
                                  ? 'border-sky-300 bg-sky-100 text-sky-900'
                                  : row.matchKind === 'beyond-7d-window'
                                    ? 'border-stone-300 bg-stone-100 text-stone-700'
                                    : 'border-amber-300 bg-amber-100 text-amber-900'

                            const statusText =
                              row.matchKind === 'exact-1to1'
                                ? '1:1 osuma'
                                : row.matchKind === 'series-match'
                                  ? 'Sarjaosuma'
                                  : row.matchKind === 'beyond-7d-window'
                                    ? '>7 vrk ikkuna'
                                    : 'Ei osumaa'

                            return (
                              <tr key={`${row.karo.id}-${row.karo.startDate ?? ''}`}>
                                <td className="px-3 py-2">
                                  <div className="font-semibold text-[#2E211B]">
                                    {row.karo.title}
                                  </div>
                                  <div className="text-[11px] text-stone-500">
                                    {formatDateTimeFi(row.karo.startDate)}
                                  </div>
                                </td>
                                <td className="px-3 py-2 whitespace-nowrap">
                                  <span
                                    className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadge}`}
                                  >
                                    {statusText}
                                  </span>
                                </td>
                                <td className="px-3 py-2">
                                  <div className="text-[#2E211B]">
                                    <span className="font-medium">v2:</span>{' '}
                                    {row.matched?.venue.name ?? '—'}
                                  </div>
                                  <div className="text-stone-600">
                                    <span className="font-medium">Karo:</span>{' '}
                                    {row.karo.locationName ?? '—'}
                                  </div>
                                </td>
                                <td className="px-3 py-2 font-mono text-[11px]">
                                  <div className="text-[#2E211B]">
                                    {row.v2Coords
                                      ? `${row.v2Coords.lat.toFixed(5)}, ${row.v2Coords.lon.toFixed(5)}`
                                      : '—'}
                                  </div>
                                  <div className="text-stone-500">
                                    {row.karoCoords
                                      ? `${row.karoCoords.lat.toFixed(5)}, ${row.karoCoords.lon.toFixed(5)}`
                                      : '—'}
                                  </div>
                                </td>
                                <td
                                  className={`px-3 py-2 text-right font-mono whitespace-nowrap ${distColor}`}
                                >
                                  {row.distanceMeters !== null
                                    ? `${row.distanceMeters} m`
                                    : '—'}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Otsikkopohjainen eroanalyysi */}
                {diffSummary && (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                      <h3 className="text-sm font-bold text-emerald-950">
                        Vain uudessa Postgres v2:ssa ({diffSummary.onlyInV2.length}{' '}
                        kpl · yhteisiä {diffSummary.sharedCount})
                      </h3>
                      {diffSummary.onlyInV2.length === 0 ? (
                        <p className="mt-2 text-xs text-stone-600">
                          Kaikki v2-tapahtumat löytyvät myös vanhasta syötteestä.
                        </p>
                      ) : (
                        <ul className="mt-2 space-y-1.5 text-xs">
                          {diffSummary.onlyInV2.slice(0, 15).map((evt) => (
                            <li
                              key={evt.id}
                              className="flex items-start justify-between gap-2 border-b border-emerald-100 pb-1 last:border-0"
                            >
                              <span className="font-medium text-[#2E211B]">
                                {evt.title}
                              </span>
                              <span className="shrink-0 text-stone-600">
                                {evt.source} · {evt.venue.municipality ?? '—'}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
                      <h3 className="text-sm font-bold text-amber-950">
                        Vain vanhassa /api/events:ssä (
                        {diffSummary.onlyInLegacy.length} kpl)
                      </h3>
                      {diffSummary.onlyInLegacy.length === 0 ? (
                        <p className="mt-2 text-xs text-stone-600">
                          Ei vanhalle syötteelle ainutlaatuisia otsikoita.
                        </p>
                      ) : (
                        <ul className="mt-2 space-y-1.5 text-xs">
                          {diffSummary.onlyInLegacy.slice(0, 15).map((evt) => (
                            <li
                              key={evt.id}
                              className="flex items-start justify-between gap-2 border-b border-amber-100 pb-1 last:border-0"
                            >
                              <span className="font-medium text-[#2E211B]">
                                {evt.title}
                              </span>
                              <span className="shrink-0 text-stone-600">
                                {evt.source ?? 'legacy'} · {evt.city ?? '—'}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}
    </main>
  )
}
