'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Filter,
  HeartHandshake,
  MapPin,
  RefreshCw,
  Repeat,
  Search,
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

export interface TukiEventsAndComparePanelProps {
  mode: 'events' | 'compare' | 'seurakunnat-vs-karo'
  refreshToken: number
}

export default function TukiEventsAndComparePanel({
  mode,
  refreshToken,
}: TukiEventsAndComparePanelProps) {
  // Filters for Tapahtumat & Geo-laatu
  const [searchInput, setSearchInput] = useState('')
  const [appliedQuery, setAppliedQuery] = useState('')
  const [municipality, setMunicipality] = useState('all')
  const [ageGroup, setAgeGroup] = useState('')
  const [sourceFilter, setSourceFilter] = useState<'' | FeedSourceId>('')
  const [categoryFilter, setCategoryFilter] = useState<'' | ContentCategory>('')
  const [onlyFree, setOnlyFree] = useState(false)

  // v2 Postgres data
  const [data, setData] = useState<EventsApiResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Legacy /api/events comparison data
  const [legacyData, setLegacyData] = useState<LegacyEventsResponse | null>(null)
  const [legacyLoading, setLegacyLoading] = useState(false)
  const [legacyError, setLegacyError] = useState<string | null>(null)
  const [copiedReport, setCopiedReport] = useState(false)
  const [parishCityFilter, setParishCityFilter] = useState<string>('all')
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
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Tapahtumien lataus Postgres-kannasta epäonnistui.',
      )
    } finally {
      setLoading(false)
    }
  }, [appliedQuery, municipality, ageGroup, sourceFilter, categoryFilter, onlyFree])

  useEffect(() => {
    void fetchV2Events()
  }, [fetchV2Events, refreshToken])

  const fetchLegacyComparison = useCallback(async () => {
    setLegacyLoading(true)
    setLegacyError(null)
    try {
      const res = await fetch('/api/events', { cache: 'no-store' })
      const json = (await res.json()) as LegacyEventsResponse & { error?: string }
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`)
      }
      setLegacyData(json)
    } catch (err) {
      setLegacyError(
        err instanceof Error
          ? err.message
          : 'Vanhan /api/events-syötteen lataus epäonnistui.',
      )
    } finally {
      setLegacyLoading(false)
    }
  }, [])

  useEffect(() => {
    if (
      (mode === 'compare' || mode === 'seurakunnat-vs-karo') &&
      !legacyData &&
      !legacyLoading
    ) {
      void fetchLegacyComparison()
    }
  }, [mode, legacyData, legacyLoading, fetchLegacyComparison])

  const geoStats = useMemo(() => {
    const counts: Record<GeoConfidence, number> = {
      exact: 0,
      'municipality-fallback': 0,
      unverified: 0,
    }
    for (const evt of data?.events ?? []) {
      counts[evt.venue.geoConfidence] = (counts[evt.venue.geoConfidence] ?? 0) + 1
    }
    return counts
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

    const seurakunnatByCity: Record<string, number> = {}
    for (const city of PKS_CITIES) {
      seurakunnatByCity[city] = 0
    }
    for (const evt of seurakunnatEvents) {
      const city = evt.venue.municipality ?? 'Muu'
      seurakunnatByCity[city] = (seurakunnatByCity[city] ?? 0) + 1
    }

    const nowMs = Date.now()
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000

    const rows = karoEvents.map((karo) => {
      const karoTitle = normalizeMatchTitle(karo.title)
      const karoDateKey = toHelsinkiDateKey(karo.startDate)
      const karoCoords = extractLegacyCoords(karo)

      let matched =
        (karo.url &&
          seurakunnatEvents.find(
            (e) => e.url && e.url.trim() === karo.url?.trim(),
          )) ||
        undefined
      let matchKind:
        | 'exact-1to1'
        | 'series-match'
        | 'beyond-7d-window'
        | 'missing' = 'missing'

      if (matched) {
        matchKind = 'exact-1to1'
      } else {
        matched = seurakunnatEvents.find(
          (e) =>
            normalizeMatchTitle(e.title) === karoTitle &&
            toHelsinkiDateKey(e.startTime) === karoDateKey,
        )
        if (matched) {
          matchKind = 'exact-1to1'
        } else {
          const seriesCandidate = seurakunnatEvents.find(
            (e) => normalizeMatchTitle(e.title) === karoTitle,
          )
          const karoStartMs = karo.startDate
            ? Date.parse(karo.startDate)
            : Number.NaN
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
    const seriesMatches = rows.filter(
      (r) => r.matchKind === 'series-match',
    ).length
    const withDistance = rows.filter((r) => r.distanceMeters !== null)
    const maxDistanceMeters =
      withDistance.length > 0
        ? Math.max(...withDistance.map((r) => r.distanceMeters as number))
        : null

    return {
      rows,
      totalKaro: karoEvents.length,
      totalSeurakunnat: seurakunnatEvents.length,
      seurakunnatByCity,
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
      '# Rinnakkaisvertailu: akocoreproto-antigravity vs. vanha /api/events',
      '',
      `- **Aikaleima:** ${formatDateTimeFi(new Date().toISOString())}`,
      `- **Aktiiviset suodattimet (akocoreproto-antigravity):** ${filterParts.length > 0 ? filterParts.join(', ') : 'Ei aktiivisia suodattimia'}`,
      `- **Viimeisin synkronointi (akocoreproto-antigravity):** ${formatDateTimeFi(data.syncMeta.lastSyncedAt)}`,
      '',
      '## Yhteenveto lähteittäin',
      '',
      '| Mittari | akocoreproto-antigravity | Vanha `/api/events` |',
      '| :--- | ---: | ---: |',
      `| Yhteensä | ${data.total} | ${legacyTotal} |`,
      `| Linked Events | ${data.countsBySource['linked-events']} | ${legacyData.sources?.linkedEventsCount ?? 0} |`,
      `| Lähellä.fi | ${data.countsBySource.lahella} | ${legacyData.sources?.lahellaCount ?? 0} |`,
      `| Seurakunnat (akocoreproto-antigravity) | ${data.countsBySource.seurakunnat ?? 0} | 0 |`,
      `| EventPulse (Karo) | 0 | ${legacyData.sources?.karoCount ?? 0} |`,
      `| Geo exact (akocoreproto-antigravity) | ${geoStats.exact} / ${data.total} | — |`,
      `| Geo municipality-fallback (akocoreproto-antigravity) | ${geoStats['municipality-fallback']} | — |`,
      `| Geo unverified (akocoreproto-antigravity) | ${geoStats.unverified} | — |`,
      '',
      '## Kuntakohtainen vertailu',
      '',
      '| Kunta | akocoreproto-antigravity | Vanha `/api/events` |',
      '| :--- | ---: | ---: |',
      ...PKS_CITIES.map(
        (city) =>
          `| ${city} | ${data.countsByMunicipality[city] ?? 0} | ${legacyData.sources?.byCity?.[city] ?? 0} |`,
      ),
      '',
    ]

    if (karoCoordComparison && karoCoordComparison.totalKaro > 0) {
      lines.push(
        `## 1:1 Koordinaattivertailu: Seurakunnat (akocoreproto-antigravity) vs. Karon EventPulse (${karoCoordComparison.totalKaro} kpl)`,
        '',
        `- **Seurakunnat (akocoreproto-antigravity) yhteensä:** ${karoCoordComparison.totalSeurakunnat} (Helsinki ${karoCoordComparison.seurakunnatByCity.Helsinki ?? 0}, Espoo ${karoCoordComparison.seurakunnatByCity.Espoo ?? 0}, Vantaa ${karoCoordComparison.seurakunnatByCity.Vantaa ?? 0}, Kauniainen ${karoCoordComparison.seurakunnatByCity.Kauniainen ?? 0})`,
        `- **1:1 osumat:** ${karoCoordComparison.exactMatches} · **Sarjaosumat:** ${karoCoordComparison.seriesMatches} · **Suurin koordinaattiero:** ${karoCoordComparison.maxDistanceMeters !== null ? `${karoCoordComparison.maxDistanceMeters} m` : '—'}`,
        '',
        '| Tapahtuma | Pvm | Tila | Paikka (akocoreproto-antigravity) | Ero (m) |',
        '| :--- | :--- | :--- | :--- | ---: |',
        ...karoCoordComparison.rows.map((r) => {
          const status =
            r.matchKind === 'exact-1to1'
              ? '1:1 osuma'
              : r.matchKind === 'series-match'
                ? 'Sarjaosuma'
                : r.matchKind === 'beyond-7d-window'
                  ? '>7 vrk ikkuna'
                  : 'Ei osumaa'
          return `| ${r.karo.title} | ${toHelsinkiDateKey(r.karo.startDate) ?? '—'} | ${status} | ${r.matched?.venue.name ?? '—'} | ${r.distanceMeters !== null ? `${r.distanceMeters} m` : '—'} |`
        }),
        '',
      )
    }

    lines.push(
      '## Eroanalyysi (otsikkopohjainen)',
      '',
      `- **Yhteiset otsikot:** ${diffSummary.sharedCount}`,
      `- **Vain akocoreproto-antigravity-kannassa:** ${diffSummary.onlyInV2.length}`,
      `- **Vain vanhassa \`/api/events\`:ssä:** ${diffSummary.onlyInLegacy.length}`,
      '',
      `### Vain akocoreproto-antigravity-kannassa (${diffSummary.onlyInV2.length} kpl)`,
      '',
      ...(diffSummary.onlyInV2.length === 0
        ? ['- (Ei eroja)']
        : diffSummary.onlyInV2.map(
            (evt) =>
              `- ${evt.title} (${evt.source} · ${evt.venue.municipality ?? '—'} · ${formatDateTimeFi(evt.startTime)})`,
          )),
      '',
      `### Vain vanhassa \`/api/events\`:ssä (${diffSummary.onlyInLegacy.length} kpl)`,
      '',
      ...(diffSummary.onlyInLegacy.length === 0
        ? ['- (Ei eroja)']
        : diffSummary.onlyInLegacy.map(
            (evt) =>
              `- ${evt.title} (${evt.source ?? 'legacy'} · ${evt.city ?? '—'} · ${formatDateTimeFi(evt.startDate)})`,
          )),
    )

    return lines.join('\n')
  }, [
    data,
    legacyData,
    diffSummary,
    karoCoordComparison,
    appliedQuery,
    municipality,
    ageGroup,
    sourceFilter,
    categoryFilter,
    onlyFree,
    geoStats,
  ])

  const buildSeurakunnatVsKaroMarkdown = useCallback((): string => {
    if (!karoCoordComparison || !data) return ''
    const beyond7d = karoCoordComparison.rows.filter(
      (r) => r.matchKind === 'beyond-7d-window',
    ).length
    const missing = karoCoordComparison.rows.filter(
      (r) => r.matchKind === 'missing',
    ).length

    const lines: string[] = [
      '# Vertailu: Seurakunnat (akocoreproto-antigravity) vs. Karon EventPulse',
      '',
      `- **Aikaleima:** ${formatDateTimeFi(new Date().toISOString())}`,
      `- **Tavoite:** \`seurakunnat\`-syöte korvaa siirtymävaiheen jälkeen Karon \`karo-eventpulse-feed\`-toteutuksen kokonaan.`,
      `- **Seurakunnat (akocoreproto-antigravity):** ${karoCoordComparison.totalSeurakunnat} tapahtumaa (Helsinki ${karoCoordComparison.seurakunnatByCity.Helsinki ?? 0}, Espoo ${karoCoordComparison.seurakunnatByCity.Espoo ?? 0}, Vantaa ${karoCoordComparison.seurakunnatByCity.Vantaa ?? 0}, Kauniainen ${karoCoordComparison.seurakunnatByCity.Kauniainen ?? 0})`,
      `- **EventPulse (Karo benchmark):** ${karoCoordComparison.totalKaro} tapahtumaa`,
      `- **1:1 osumat:** ${karoCoordComparison.exactMatches} | **Sarjaosumat:** ${karoCoordComparison.seriesMatches} | **>7 vrk KML-ikkuna:** ${beyond7d} | **Ei osumaa:** ${missing}`,
      `- **Suurin koordinaattiero:** ${karoCoordComparison.maxDistanceMeters !== null ? `${karoCoordComparison.maxDistanceMeters} m` : '—'}`,
      '',
      '| Karon EventPulse -tapahtuma | Pvm | Osumatila | Paikka (akocoreproto-antigravity) | Ero (m) |',
      '| :--- | :--- | :--- | :--- | ---: |',
      ...karoCoordComparison.rows.map((r) => {
        const status =
          r.matchKind === 'exact-1to1'
            ? '1:1 osuma'
            : r.matchKind === 'series-match'
              ? 'Sarjaosuma'
              : r.matchKind === 'beyond-7d-window'
                ? '>7 vrk ikkuna'
                : 'Ei osumaa'
        return `| ${r.karo.title} | ${toHelsinkiDateKey(r.karo.startDate) ?? '—'} | ${status} | ${r.matched?.venue.name ?? '—'} | ${r.distanceMeters !== null ? `${r.distanceMeters} m` : '—'} |`
      }),
    ]
    return lines.join('\n')
  }, [karoCoordComparison, data])

  const handleCopyReport = async (overrideMarkdown?: string) => {
    const markdown = overrideMarkdown ?? buildComparisonMarkdown()
    if (!markdown) return
    let copied = false
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(markdown)
        copied = true
      } catch {
        copied = false
      }
    }
    if (!copied) {
      const textarea = document.createElement('textarea')
      textarea.value = markdown
      textarea.style.position = 'fixed'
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

  const hasActiveFilters =
    appliedQuery !== '' ||
    municipality !== 'all' ||
    ageGroup !== '' ||
    sourceFilter !== '' ||
    categoryFilter !== '' ||
    onlyFree

  const resetAllFilters = () => {
    setSearchInput('')
    setAppliedQuery('')
    setMunicipality('all')
    setAgeGroup('')
    setSourceFilter('')
    setCategoryFilter('')
    setOnlyFree(false)
  }

  if (mode === 'events') {
    return (
      <section className="mt-5 space-y-4">
        {/* Haku- ja suodatinpalkki */}
        <div className="rounded-2xl border border-[#7E7A70]/50 bg-white p-4 shadow-xs">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              setAppliedQuery(searchInput.trim())
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <div className="relative min-w-[220px] flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#574941]"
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
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#2E211B] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#46332a]"
            >
              <Search className="h-4 w-4" strokeWidth={2} />
              Hae
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[#7E7A70] bg-white px-3 py-2 text-sm font-medium text-[#2E211B] hover:bg-[#F0EEE9]"
              >
                <X className="h-4 w-4" strokeWidth={2} />
                Tyhjennä
              </button>
            )}
          </form>

          {/* Pikahaut */}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[#574941]">Pikahaut:</span>
            {QUICK_SEARCH_TERMS.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => {
                  setSearchInput(term)
                  setAppliedQuery(term)
                }}
                className="min-h-9 rounded-full border border-[#7E7A70]/60 bg-[#F7F6F3] px-3 py-1 font-medium text-[#2E211B] transition hover:border-[#9E4B16] hover:bg-white"
              >
                {term}
              </button>
            ))}
          </div>

          {/* Kunta, lähde, kategoria, ikäryhmä, maksuton */}
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <label className="block text-xs font-semibold text-[#574941]">
              Kunta
              <select
                value={municipality}
                onChange={(e) => setMunicipality(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] bg-white px-3 py-2 text-sm font-normal text-[#2E211B]"
              >
                <option value="all">Kaikki PKS-kunnat</option>
                {PKS_CITIES.map((city) => (
                  <option key={city} value={city}>
                    {city} ({data?.countsByMunicipality[city] ?? 0})
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-semibold text-[#574941]">
              Tietolähde
              <select
                value={sourceFilter}
                onChange={(e) =>
                  setSourceFilter(e.target.value as '' | FeedSourceId)
                }
                className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] bg-white px-3 py-2 text-sm font-normal text-[#2E211B]"
              >
                <option value="">Kaikki lähteet</option>
                {(['linked-events', 'lahella', 'seurakunnat'] as const).map(
                  (src) => (
                    <option key={src} value={src}>
                      {SOURCE_LABELS[src]} ({data?.countsBySource[src] ?? 0})
                    </option>
                  ),
                )}
              </select>
            </label>

            <label className="block text-xs font-semibold text-[#574941]">
              Kategoria
              <select
                value={categoryFilter}
                onChange={(e) =>
                  setCategoryFilter(e.target.value as '' | ContentCategory)
                }
                className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] bg-white px-3 py-2 text-sm font-normal text-[#2E211B]"
              >
                <option value="">Kaikki kategoriat</option>
                {(['perhe-ja-harrastus', 'tuki-ja-mielenterveys'] as const).map(
                  (cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_LABELS[cat]}
                    </option>
                  ),
                )}
              </select>
            </label>

            <label className="block text-xs font-semibold text-[#574941]">
              Ikäryhmä
              <select
                value={ageGroup}
                onChange={(e) => setAgeGroup(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] bg-white px-3 py-2 text-sm font-normal text-[#2E211B]"
              >
                <option value="">Kaikki ikäryhmät</option>
                {CANONICAL_AGE_FILTERS.map((ag) => (
                  <option key={ag} value={ag}>
                    {ag}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex items-end">
              <label className="inline-flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xl border border-[#7E7A70] bg-[#F7F6F3] px-3 py-2 text-xs font-semibold text-[#2E211B]">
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

          {/* Geo-laadun pikaerittely suodatetulle listalle */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 font-semibold text-[#2E211B]">
                <Filter className="h-3.5 w-3.5" strokeWidth={2} />
                Näytetään {data?.events.length ?? 0} / {data?.total ?? 0}{' '}
                tapahtumaa
              </span>
              <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-900">
                exact: {geoStats.exact}
              </span>
              <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-900">
                fallback: {geoStats['municipality-fallback']}
              </span>
              <span className="rounded-full border border-rose-300 bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-900">
                unverified: {geoStats.unverified}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void fetchV2Events()}
              disabled={loading}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[#7E7A70]/60 bg-white px-2.5 py-1 font-semibold text-[#2E211B] hover:bg-[#F0EEE9]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                strokeWidth={2}
              />
              Päivitä lista
            </button>
          </div>
        </div>

        {loadError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900"
          >
            {loadError}
          </div>
        )}

        {loading && !data ? (
          <p className="text-sm text-[#574941]">Ladataan tapahtumia…</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {(data?.events ?? []).map((evt) => {
              const lahellaUrl =
                evt.source === 'lahella'
                  ? evt.url || buildLahellaPublicUrl(evt.sourceId)
                  : evt.url

              return (
                <article
                  key={evt.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#7E7A70]/50 bg-white p-4 shadow-xs"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <SourceBadge source={evt.source} />
                      <GeoConfidenceBadge confidence={evt.venue.geoConfidence} />
                      <ContentCategoryBadge category={evt.contentCategory} />
                      <ClassificationMethodBadge
                        method={evt.classificationMethod}
                      />
                      {evt.isFree && (
                        <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                          Maksuton
                        </span>
                      )}
                      {evt.recurrenceEnd && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-[#F0EEE9] px-2 py-0.5 text-[11px] font-medium text-[#2E211B]">
                          <Repeat className="h-3 w-3" strokeWidth={2} />
                          Toistuva
                        </span>
                      )}
                    </div>

                    <h3 className="mt-2 text-base font-bold text-[#2E211B]">
                      {evt.title}
                    </h3>

                    <div className="mt-1.5 space-y-1 text-xs text-[#574941]">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                        <span>{formatDateTimeFi(evt.startTime)}</span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <MapPin
                          className="mt-0.5 h-3.5 w-3.5 shrink-0"
                          strokeWidth={2}
                        />
                        <span>
                          <strong className="text-[#2E211B]">
                            {evt.venue.name}
                          </strong>
                          {[
                            evt.venue.streetAddress,
                            evt.venue.postalCode,
                            evt.venue.municipality,
                          ]
                            .filter(Boolean)
                            .join(', ')
                            ? ` — ${[
                                evt.venue.streetAddress,
                                evt.venue.postalCode,
                                evt.venue.municipality,
                              ]
                                .filter(Boolean)
                                .join(', ')}`
                            : ''}
                        </span>
                      </div>
                      {evt.venue.lat !== null && evt.venue.lon !== null && (
                        <div className="font-mono text-[11px] text-stone-500">
                          {evt.venue.lat.toFixed(5)}, {evt.venue.lon.toFixed(5)}
                        </div>
                      )}
                    </div>

                    {evt.description && (
                      <p className="mt-2 line-clamp-2 text-xs text-[#574941]">
                        {evt.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-2.5 text-xs">
                    {evt.source === 'lahella' ? (
                      <span className="font-semibold text-violet-900">
                        Lähde: Lähellä.fi
                      </span>
                    ) : (
                      <span className="text-[#574941]">
                        {evt.ageGroups.join(', ') || 'Kaikenikäisille'}
                      </span>
                    )}

                    {lahellaUrl && (
                      <a
                        href={lahellaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#9E4B16] underline hover:text-[#7c3910]"
                      >
                        {evt.source === 'lahella'
                          ? 'Avaa Lähellä.fi-palvelussa'
                          : 'Avaa alkuperäinen sivu'}
                        <ExternalLink className="h-3.5 w-3.5" strokeWidth={2} />
                      </a>
                    )}
                  </div>
                </article>
              )
            })}
            {(data?.events.length ?? 0) === 0 && (
              <p className="col-span-full py-6 text-center text-sm text-[#574941]">
                Valituilla suodattimilla ei löytynyt tapahtumia.
              </p>
            )}
          </div>
        )}
      </section>
    )
  }

  if (mode === 'seurakunnat-vs-karo') {
    const seurakunnatAll = (data?.events ?? []).filter(
      (evt) => evt.source === 'seurakunnat',
    )
    const seurakunnatFiltered =
      parishCityFilter === 'all'
        ? seurakunnatAll
        : seurakunnatAll.filter(
            (evt) => evt.venue.municipality === parishCityFilter,
          )
    const beyond7dCount =
      karoCoordComparison?.rows.filter((r) => r.matchKind === 'beyond-7d-window')
        .length ?? 0

    return (
      <section className="mt-5 space-y-5">
        <div className="rounded-2xl border border-teal-700/40 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <span className="inline-flex items-center rounded-full border border-teal-300 bg-teal-100 px-2.5 py-0.5 text-xs font-semibold text-teal-950">
                Siirtymävaiheen vertailu — korvaa Karon EventPulse-toteutuksen
              </span>
              <h2 className="font-display mt-2 text-lg font-bold text-[#2E211B]">
                Seurakunnat (akocoreproto-antigravity) vs. Karon EventPulse
              </h2>
              <p className="mt-1 max-w-3xl text-sm text-[#574941]">
                Uusi avoimiin lähteisiin perustuva{' '}
                <code className="rounded bg-[#F0EEE9] px-1 text-xs">
                  seurakunnat
                </code>
                -adapteri (Kirkontapahtumat.fi KML + Vantaan seurakuntien
                WP-JSON) tulee korvaamaan Karon{' '}
                <code className="rounded bg-[#F0EEE9] px-1 text-xs">
                  karo-eventpulse-feed
                </code>
                -syötteen kokonaan. Tässä näkymässä verrataan kattavuutta ja
                1:1-koordinaattitarkkuutta ennen lopullista siirtymää.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void fetchV2Events()
                  void fetchLegacyComparison()
                }}
                disabled={legacyLoading || loading}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#7E7A70] bg-[#F7F6F3] px-4 py-2 text-sm font-semibold text-[#2E211B] hover:bg-[#F0EEE9] disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-4 w-4 ${legacyLoading || loading ? 'animate-spin' : ''}`}
                  strokeWidth={2}
                />
                {legacyLoading ? 'Haetaan…' : 'Päivitä vertailu'}
              </button>

              <button
                type="button"
                onClick={() =>
                  void handleCopyReport(buildSeurakunnatVsKaroMarkdown())
                }
                disabled={!karoCoordComparison || legacyLoading}
                className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  copiedReport
                    ? 'border-emerald-400 bg-emerald-100 text-emerald-900'
                    : 'border-[#7E7A70] bg-white text-[#2E211B] hover:bg-[#F0EEE9]'
                }`}
              >
                {copiedReport ? (
                  <>
                    <Check className="h-4 w-4" strokeWidth={2} />
                    Raportti kopioitu!
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" strokeWidth={2} />
                    Kopioi vertailuraportti
                  </>
                )}
              </button>
            </div>
          </div>

          {legacyError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900"
            >
              Vanhan /api/events-syötteen (Karo EventPulse) haku epäonnistui:{' '}
              {legacyError}
            </div>
          )}

          {legacyLoading && !karoCoordComparison && (
            <p className="mt-4 text-sm text-[#574941]">
              Ladataan Seurakunnat-syötettä ja Karon EventPulse-vertailuaineistoa…
            </p>
          )}

          {karoCoordComparison && (
            <div className="mt-5 space-y-5">
              {/* 4 tiivistä yhteenvetokorttia */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-teal-300 bg-teal-50/60 p-4">
                  <div className="text-xs font-semibold text-teal-950">
                    Seurakunnat (akocoreproto-antigravity)
                  </div>
                  <div className="mt-1 text-2xl font-bold text-teal-950">
                    {karoCoordComparison.totalSeurakunnat}
                  </div>
                  <div className="mt-1 text-xs text-teal-900">
                    Hki {karoCoordComparison.seurakunnatByCity.Helsinki ?? 0} ·
                    Esp {karoCoordComparison.seurakunnatByCity.Espoo ?? 0} · Van{' '}
                    {karoCoordComparison.seurakunnatByCity.Vantaa ?? 0} · Kau{' '}
                    {karoCoordComparison.seurakunnatByCity.Kauniainen ?? 0}
                  </div>
                </div>

                <div className="rounded-xl border border-[#7E7A70]/50 bg-[#F0EEE9] p-4">
                  <div className="text-xs font-semibold text-[#574941]">
                    EventPulse (Karo benchmark)
                  </div>
                  <div className="mt-1 text-2xl font-bold text-[#2E211B]">
                    {karoCoordComparison.totalKaro}
                  </div>
                  <div className="mt-1 text-xs text-[#574941]">
                    Lähde: vanha <code>/api/events</code> (Helsinki / Töölö)
                  </div>
                </div>

                <div className="rounded-xl border border-emerald-300 bg-emerald-50/60 p-4">
                  <div className="text-xs font-semibold text-emerald-950">
                    1:1 osumat &amp; sarjaosumat
                  </div>
                  <div className="mt-1 text-2xl font-bold text-emerald-950">
                    {karoCoordComparison.exactMatches} /{' '}
                    {karoCoordComparison.totalKaro}
                  </div>
                  <div className="mt-1 text-xs text-emerald-900">
                    Sarjaosumat: {karoCoordComparison.seriesMatches} · &gt;7 vrk
                    ikkuna: {beyond7dCount}
                  </div>
                </div>

                <div className="rounded-xl border border-[#7E7A70]/50 bg-white p-4">
                  <div className="text-xs font-semibold text-[#574941]">
                    Suurin koordinaattiero
                  </div>
                  <div className="mt-1 text-2xl font-bold text-[#2E211B]">
                    {karoCoordComparison.maxDistanceMeters !== null
                      ? `${karoCoordComparison.maxDistanceMeters} m`
                      : '—'}
                  </div>
                  <div className="mt-1 text-xs text-[#574941]">
                    Haversine-etäisyys (akocoreproto-antigravity vs. Karo)
                  </div>
                </div>
              </div>

              {/* 1:1 Koordinaattivertailutaulukko */}
              <div role="region" aria-label="Vieritettävä taulukko" tabIndex={0} className="overflow-x-auto rounded-xl border border-[#7E7A70]/40 bg-white">
                <table className="w-full min-w-[700px] text-left text-xs">
                  <caption className="sr-only">
                    Seurakunnat ja Karon EventPulse 1:1 koordinaattivertailu
                  </caption>
                  <thead className="bg-[#F7F6F3] text-[#574941] uppercase">
                    <tr>
                      <th scope="col" className="px-3 py-2.5">
                        Karon EventPulse -tapahtuma &amp; pvm
                      </th>
                      <th scope="col" className="px-3 py-2.5">Osumatila</th>
                      <th scope="col" className="px-3 py-2.5">
                        Paikka (akocoreproto-antigravity vs. Karo)
                      </th>
                      <th scope="col" className="px-3 py-2.5">
                        Koordinaatit (akocoreproto-antigravity / Karo)
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right">Ero (m)</th>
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
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-[#2E211B]">
                              {row.karo.title}
                            </div>
                            <div className="text-[11px] text-[#574941]">
                              {formatDateTimeFi(row.karo.startDate)}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadge}`}
                            >
                              {statusText}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="text-[#2E211B]">
                              <span className="font-medium">
                                akocoreproto-antigravity:
                              </span>{' '}
                              {row.matched?.venue.name ?? '—'}
                            </div>
                            <div className="text-[#574941]">
                              <span className="font-medium">Karo:</span>{' '}
                              {row.karo.locationName ?? '—'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px]">
                            <div className="text-[#2E211B]">
                              {row.v2Coords
                                ? `${row.v2Coords.lat.toFixed(5)}, ${row.v2Coords.lon.toFixed(5)}`
                                : '—'}
                            </div>
                            <div className="text-[#574941]">
                              {row.karoCoords
                                ? `${row.karoCoords.lat.toFixed(5)}, ${row.karoCoords.lon.toFixed(5)}`
                                : '—'}
                            </div>
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono whitespace-nowrap ${distColor}`}
                          >
                            {row.distanceMeters !== null
                              ? `${row.distanceMeters} m`
                              : '—'}
                          </td>
                        </tr>
                      )
                    })}
                    {karoCoordComparison.rows.length === 0 && (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-3 py-4 text-center text-[#574941]"
                        >
                          Vanhassa /api/events-syötteessä ei ollut
                          karo-eventpulse-feed-tapahtumia.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Kuntakohtainen esikatselu uuden seurakunnat-lähteen tapahtumista */}
              <div className="rounded-xl border border-[#7E7A70]/40 bg-[#F7F6F3] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#2E211B]">
                      Uuden seurakunnat-syötteen kattavuus koko PKS-alueella (
                      {seurakunnatFiltered.length} / {seurakunnatAll.length} kpl)
                    </h3>
                    <p className="text-xs text-[#574941]">
                      Karon benchmark kattoi vain Helsingin (Töölö); uusi
                      syöte kattaa lisäksi Espoon, Vantaan ja Kauniaisten
                      seurakunnat.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(['all', ...PKS_CITIES] as const).map((city) => (
                      <button
                        key={city}
                        type="button"
                        onClick={() => setParishCityFilter(city)}
                        className={`min-h-10 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          parishCityFilter === city
                            ? 'border-[#9E4B16] bg-[#9E4B16] text-white'
                            : 'border-[#7E7A70] bg-white text-[#2E211B] hover:bg-[#F0EEE9]'
                        }`}
                      >
                        {city === 'all'
                          ? `Kaikki (${seurakunnatAll.length})`
                          : `${city} (${karoCoordComparison.seurakunnatByCity[city] ?? 0})`}
                      </button>
                    ))}
                  </div>
                </div>

                <ul className="mt-3 max-h-72 space-y-1.5 overflow-y-auto pr-1 text-xs">
                  {seurakunnatFiltered.slice(0, 40).map((evt) => (
                    <li
                      key={evt.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-semibold text-[#2E211B]">
                          {evt.title}
                        </span>
                        <span className="ml-2 text-[#574941]">
                          {evt.venue.name} ({evt.venue.municipality ?? '—'})
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-[#574941]">
                          {formatDateTimeFi(evt.startTime)}
                        </span>
                        <GeoConfidenceBadge confidence={evt.venue.geoConfidence} />
                      </div>
                    </li>
                  ))}
                  {seurakunnatFiltered.length === 0 && (
                    <li className="py-3 text-center text-[#574941]">
                      Ei seurakuntatapahtumia valitussa kunnassa.
                    </li>
                  )}
                </ul>
              </div>
            </div>
          )}
        </div>
      </section>
    )
  }

  // mode === 'compare'
  return (
    <section className="mt-5 space-y-5">
      <div className="rounded-2xl border border-[#7E7A70]/50 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#2E211B]">
              Rinnakkaisvertailu: akocoreproto-antigravity vs. vanha /api/events
              &amp; Karon EventPulse
            </h2>
            <p className="mt-1 max-w-3xl text-sm text-[#574941]">
              Vertaa determinististä{' '}
              <code className="rounded bg-[#F0EEE9] px-1 text-xs">
                akocoreproto-antigravity
              </code>
              -putkea vanhaan{' '}
              <code className="rounded bg-[#F0EEE9] px-1 text-xs">
                /api/events
              </code>
              -reittiin (vain luku), sisältäen kuntakohtaiset määrät, täydet
              erolistat sekä 1:1-koordinaattivertailun{' '}
              <code className="rounded bg-[#F0EEE9] px-1 text-xs">
                seurakunnat
              </code>
              -lähteen ja Karon EventPulse-syötteen välillä.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void fetchV2Events()
                void fetchLegacyComparison()
              }}
              disabled={legacyLoading || loading}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#7E7A70] bg-[#F7F6F3] px-4 py-2 text-sm font-semibold text-[#2E211B] hover:bg-[#F0EEE9] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${legacyLoading || loading ? 'animate-spin' : ''}`}
                strokeWidth={2}
              />
              {legacyLoading ? 'Haetaan /api/events…' : 'Päivitä vertailu'}
            </button>

            <button
              type="button"
              onClick={() => void handleCopyReport()}
              disabled={!legacyData || !data || !diffSummary || legacyLoading}
              className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                copiedReport
                  ? 'border-emerald-400 bg-emerald-100 text-emerald-900'
                  : 'border-[#7E7A70] bg-white text-[#2E211B] hover:bg-[#F0EEE9]'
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
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900"
          >
            Vanhan /api/events-reitin haku epäonnistui: {legacyError}
          </div>
        )}

        {legacyLoading && !legacyData && (
          <p className="mt-4 text-sm text-[#574941]">
            Haetaan vanhaa <code>/api/events</code>-syötettä vertailuun…
          </p>
        )}

        {legacyData && data && (
          <div className="mt-5 space-y-5">
            {/* Lähdekohtainen rinnakkaisvertailu */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-[#9E4B16]/40 bg-[#F7F6F3] p-4">
                <h3 className="text-sm font-bold text-[#9E4B16]">
                  akocoreproto-antigravity (/api/akocoreproto-antigravity/events)
                </h3>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <dt className="text-xs text-[#574941]">Yhteensä</dt>
                    <dd className="text-xl font-bold">{data.total}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#574941]">Linked Events</dt>
                    <dd className="text-xl font-bold">
                      {data.countsBySource['linked-events']}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#574941]">Lähellä.fi</dt>
                    <dd className="text-xl font-bold">
                      {data.countsBySource.lahella}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#574941]">Seurakunnat</dt>
                    <dd className="text-xl font-bold text-teal-800">
                      {data.countsBySource.seurakunnat ?? 0}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-xs text-[#574941]">Geo exact</dt>
                    <dd className="text-xl font-bold text-emerald-800">
                      {geoStats.exact} / {data.total}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-xl border border-[#7E7A70]/50 bg-[#F0EEE9] p-4">
                <h3 className="text-sm font-bold text-[#2E211B]">
                  Vanha /api/events (shellproto)
                </h3>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <dt className="text-xs text-[#574941]">Yhteensä</dt>
                    <dd className="text-xl font-bold">
                      {legacyData.total ?? legacyData.events?.length ?? 0}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#574941]">Linked Events</dt>
                    <dd className="text-xl font-bold">
                      {legacyData.sources?.linkedEventsCount ?? 0}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#574941]">Lähellä.fi</dt>
                    <dd className="text-xl font-bold">
                      {legacyData.sources?.lahellaCount ?? 0}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#574941]">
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
            <div role="region" aria-label="Vieritettävä taulukko" tabIndex={0} className="overflow-x-auto rounded-xl border border-[#7E7A70]/40">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">
                  Kuntakohtainen tapahtumamäärien vertailu
                </caption>
                <thead className="bg-[#F7F6F3] text-xs text-[#574941] uppercase">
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

            {/* 1:1 Koordinaattivertailu: Seurakunnat (akocoreproto-antigravity) vs. Karon EventPulse */}
            {karoCoordComparison && karoCoordComparison.totalKaro > 0 && (
              <div className="rounded-xl border border-teal-300 bg-teal-50/30 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-teal-950">
                      1:1 Koordinaattivertailu: Seurakunnat
                      (akocoreproto-antigravity:{' '}
                      {karoCoordComparison.totalSeurakunnat} kpl) vs. Karon
                      EventPulse ({karoCoordComparison.totalKaro} kpl)
                    </h3>
                    <p className="mt-0.5 text-xs text-[#574941]">
                      1:1 osumat:{' '}
                      <strong>{karoCoordComparison.exactMatches}</strong> ·
                      Sarjaosumat:{' '}
                      <strong>{karoCoordComparison.seriesMatches}</strong> ·
                      Suurin ero:{' '}
                      <strong>
                        {karoCoordComparison.maxDistanceMeters !== null
                          ? `${karoCoordComparison.maxDistanceMeters} m`
                          : '—'}
                      </strong>{' '}
                      · Kunnat (akocoreproto-antigravity): Hki{' '}
                      {karoCoordComparison.seurakunnatByCity.Helsinki ?? 0}, Esp{' '}
                      {karoCoordComparison.seurakunnatByCity.Espoo ?? 0}, Van{' '}
                      {karoCoordComparison.seurakunnatByCity.Vantaa ?? 0}, Kau{' '}
                      {karoCoordComparison.seurakunnatByCity.Kauniainen ?? 0}
                    </p>
                  </div>
                  <span className="text-[11px] text-[#574941]">
                    KML-ikkuna: rullaava 7 vrk
                  </span>
                </div>

                <div role="region" aria-label="Vieritettävä taulukko" tabIndex={0} className="mt-3 overflow-x-auto rounded-lg border border-stone-200 bg-white">
                  <table className="w-full min-w-[680px] text-left text-xs">
                    <caption className="sr-only">
                      Seurakunnat ja EventPulse rinnakkaisvertailu
                    </caption>
                    <thead className="bg-[#F7F6F3] text-[#574941] uppercase">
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
                              <div className="text-[11px] text-[#574941]">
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
                                <span className="font-medium">
                                  akocoreproto-antigravity:
                                </span>{' '}
                                {row.matched?.venue.name ?? '—'}
                              </div>
                              <div className="text-[#574941]">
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
                              <div className="text-[#574941]">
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
                    Vain akocoreproto-antigravity-kannassa (
                    {diffSummary.onlyInV2.length} kpl · yhteisiä{' '}
                    {diffSummary.sharedCount})
                  </h3>
                  {diffSummary.onlyInV2.length === 0 ? (
                    <p className="mt-2 text-xs text-[#574941]">
                      Kaikki akocoreproto-antigravity-tapahtumat löytyvät myös
                      vanhasta syötteestä.
                    </p>
                  ) : (
                    <ul className="mt-2 max-h-80 space-y-1.5 overflow-y-auto pr-1 text-xs">
                      {diffSummary.onlyInV2.slice(0, 25).map((evt) => (
                        <li
                          key={evt.id}
                          className="flex items-start justify-between gap-2 border-b border-emerald-100 pb-1 last:border-0"
                        >
                          <span className="font-medium text-[#2E211B]">
                            {evt.title}
                          </span>
                          <span className="shrink-0 text-[#574941]">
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
                    <p className="mt-2 text-xs text-[#574941]">
                      Ei vanhalle syötteelle ainutlaatuisia otsikoita.
                    </p>
                  ) : (
                    <ul className="mt-2 max-h-80 space-y-1.5 overflow-y-auto pr-1 text-xs">
                      {diffSummary.onlyInLegacy.slice(0, 25).map((evt) => (
                        <li
                          key={evt.id}
                          className="flex items-start justify-between gap-2 border-b border-amber-100 pb-1 last:border-0"
                        >
                          <span className="font-medium text-[#2E211B]">
                            {evt.title}
                          </span>
                          <span className="shrink-0 text-[#574941]">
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
  )
}
