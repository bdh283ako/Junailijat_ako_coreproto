'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  GitCompare,
  HeartHandshake,
  MapPin,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react'
import { PKS_CITIES } from '@/lib/perhepiiri/pksAreas'
import type {
  CanonicalEvent,
  ClassificationMethod,
  ContentCategory,
  FeedSourceId,
  GeoConfidence,
} from '@/lib/akocoreproto-antigravity'

interface FeedConfigRecord {
  source: FeedSourceId
  enabled: boolean
  timeoutMs: number
  pageSize: number
  maxPages: number
  includeGeneralFallback: boolean
  physicalPlacesOnly: boolean
  genaiEnabled: boolean
  extraExcludeKeywords: string[]
  notes: string | null
  updatedAt: string
}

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

interface AdminVenueRecord {
  id: number
  venueKey: string
  name: string
  streetAddress: string | null
  postalCode: string | null
  municipality: string | null
  district: string | null
  lat: number | null
  lon: number | null
  geoConfidence: GeoConfidence
  sourceRef: string | null
  verifiedManually: boolean
  activeEventCount: number
  updatedAt: string
}

interface AdminEventModerationRecord {
  id: string
  source: FeedSourceId
  title: string
  startTime: string
  isActive: boolean
  contentCategory: ContentCategory
  classificationMethod: ClassificationMethod
  classificationReason: string | null
  venueName: string
  municipality: string | null
  geoConfidence: GeoConfidence
}

interface SystemHealthSnapshot {
  generatedAt: string
  geminiApiKeyConfigured: boolean
  geminiClassifierModel: string
  activeEventsTotal: number
  hiddenOrExpiredEventsTotal: number
  countsBySource: Record<FeedSourceId, number>
  countsByCategory: Record<ContentCategory, number>
  venueGeoCounts: {
    exact: number
    municipalityFallback: number
    unverified: number
    verifiedManually: number
  }
  recentErrors: Array<{
    runId: number
    source: FeedSourceId
    status: 'ok' | 'partial' | 'error'
    fetchedAt: string
    error: string
  }>
  alerts: Array<{
    severity: 'ok' | 'warning' | 'error'
    title: string
    detail: string
  }>
}

interface OverviewApiResponse {
  health: SystemHealthSnapshot
  configs: FeedConfigRecord[]
  recentRuns: SyncRunSummary[]
  venuesNeedingReview: AdminVenueRecord[]
  eventsSample: AdminEventModerationRecord[]
  error?: string
}

interface DiagnoseApiResponse {
  ok?: boolean
  answer: string
  method: 'genai' | 'deterministic-fallback'
  model: string
  generatedAt: string
  fallbackReason?: string
  error?: string
}

interface EventsApiResponse {
  events: CanonicalEvent[]
  total: number
  countsBySource: Record<FeedSourceId, number>
  countsByMunicipality: Record<string, number>
  syncMeta: {
    lastSyncedAt: string | null
    latestRuns: SyncRunSummary[]
  }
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
    byCity?: Record<string, number>
  }
}

interface ConfigDraft {
  enabled: boolean
  timeoutMs: string
  pageSize: string
  maxPages: string
  includeGeneralFallback: boolean
  physicalPlacesOnly: boolean
  genaiEnabled: boolean
  extraExcludeKeywordsText: string
  notes: string
}

interface VenueDraft {
  name: string
  streetAddress: string
  postalCode: string
  municipality: string
  district: string
  lat: string
  lon: string
}

type AdminTab = 'feeds' | 'moderation' | 'troubleshoot' | 'compare'

const SOURCE_META: Record<
  FeedSourceId,
  { label: string; description: string; badgeClass: string }
> = {
  'linked-events': {
    label: 'Linked Events (Helsinki, Espoo, Vantaa)',
    description:
      'Kuntien avoin tapahtumarajapinta. Hakee perhe- ja nuorisotapahtumat sekä kirjastojen ja leikkipuistojen ohjelman.',
    badgeClass: 'border-sky-300 bg-sky-100 text-sky-900',
  },
  lahella: {
    label: 'Lähellä.fi (Järjestöt & kohtaamispaikat)',
    description:
      'Järjestöjen ja vapaaehtoisten perhekahvilat, kerhot sekä nuorten ja perheiden tukipalvelut PKS-kunnissa.',
    badgeClass: 'border-violet-300 bg-violet-100 text-violet-900',
  },
  seurakunnat: {
    label: 'Seurakunnat (Kirkontapahtumat + Vantaan seurakunnat)',
    description:
      'Avoimet seurakuntasyötteet (Helsinki/Töölö, Espoo, Kauniainen 7 pv KML + Vantaan seurakuntien WP-JSON).',
    badgeClass: 'border-teal-300 bg-teal-100 text-teal-900',
  },
  'karo-eventpulse': {
    label: 'Karo EventPulse (JSON-LD)',
    description:
      'EventPulse JSON-LD -syöte kanonisoituna yhtenäiseen 14 teeman taksonomiaan (mm. Töölön seurakunnan pidempi aikajänne).',
    badgeClass: 'border-amber-300 bg-amber-100 text-amber-900',
  },
  'kauniainen-web': {
    label: 'Kauniainen Web',
    description: 'Kauniaisten erillinen verkkosyöte (varattu tulevaan käyttöön).',
    badgeClass: 'border-stone-300 bg-stone-100 text-stone-800',
  },
}

const PRESET_QUESTIONS = [
  'Miksi jokin syöte ei hae uusia tapahtumia tai antaa virheen?',
  'Mitkä paikat kaipaavat nyt koordinaattien tarkistusta ja miten varmennan ne?',
  'Miten estän yksittäisen epäsopivan tapahtuman tai sanan näkymisen haussa?',
  'Miten luen Seurakunnat vs. EventPulse -vertailun erot oikein?',
] as const

function formatDateTimeFi(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('fi-FI', {
    timeZone: 'Europe/Helsinki',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function toHelsinkiDateKey(iso: string | null | undefined): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Helsinki',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const y = parts.find((p) => p.type === 'year')?.value ?? ''
  const m = parts.find((p) => p.type === 'month')?.value ?? ''
  const d = parts.find((p) => p.type === 'day')?.value ?? ''
  return y && m && d ? `${y}-${m}-${d}` : ''
}

function normalizeMatchTitle(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function extractLegacyCoords(
  evt: LegacyEventItem,
): { lat: number; lon: number } | null {
  if (
    evt.coordinates &&
    typeof evt.coordinates.lat === 'number' &&
    typeof evt.coordinates.lng === 'number' &&
    Number.isFinite(evt.coordinates.lat) &&
    Number.isFinite(evt.coordinates.lng)
  ) {
    return { lat: evt.coordinates.lat, lon: evt.coordinates.lng }
  }
  if (
    Array.isArray(evt.coords) &&
    evt.coords.length === 2 &&
    Number.isFinite(evt.coords[0]) &&
    Number.isFinite(evt.coords[1])
  ) {
    return { lat: evt.coords[0], lon: evt.coords[1] }
  }
  return null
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

function buildLahellaAttributionUrl(eventId: string): string {
  const key = eventId.startsWith('lahella:')
    ? eventId.slice('lahella:'.length)
    : eventId
  return `https://www.lahella.fi/fi-FI/activities/${encodeURIComponent(key)}/`
}

function toConfigDraft(cfg: FeedConfigRecord): ConfigDraft {
  return {
    enabled: cfg.enabled,
    timeoutMs: String(cfg.timeoutMs),
    pageSize: String(cfg.pageSize),
    maxPages: String(cfg.maxPages),
    includeGeneralFallback: cfg.includeGeneralFallback,
    physicalPlacesOnly: cfg.physicalPlacesOnly,
    genaiEnabled: cfg.genaiEnabled,
    extraExcludeKeywordsText: cfg.extraExcludeKeywords.join(', '),
    notes: cfg.notes ?? '',
  }
}

function GeoBadge({ confidence }: { confidence: GeoConfidence }) {
  if (confidence === 'exact') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
        Tarkka sijainti
      </span>
    )
  }
  if (confidence === 'municipality-fallback') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
        Kuntakeskipiste
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-900">
      <XCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
      Vahvistamaton
    </span>
  )
}

function StatusBadge({ status }: { status: 'ok' | 'partial' | 'error' }) {
  if (status === 'ok') {
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-300 bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900">
        OK
      </span>
    )
  }
  if (status === 'partial') {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
        Osittainen
      </span>
    )
  }
  return (
    <span className="inline-flex items-center rounded-full border border-rose-300 bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-900">
      Virhe
    </span>
  )
}

function SourcePill({ source }: { source: FeedSourceId }) {
  const meta = SOURCE_META[source]
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
    >
      {source}
    </span>
  )
}

function SimpleMarkdownBlock({ text }: { text: string }) {
  const lines = text.split('\n')

  const renderInline = (line: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={idx} className="font-semibold text-[#2E211B]">
            {part.slice(2, -2)}
          </strong>
        )
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code
            key={idx}
            className="rounded bg-stone-200/80 px-1 py-0.5 font-mono text-xs text-[#2E211B]"
          >
            {part.slice(1, -1)}
          </code>
        )
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>
    })
  }

  return (
    <div className="space-y-2 text-sm leading-relaxed text-stone-800">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim()
        if (!line) return <div key={idx} className="h-1" />
        if (line.startsWith('### ')) {
          return (
            <h3
              key={idx}
              className="pt-2 text-base font-bold text-[#2E211B]"
            >
              {renderInline(line.slice(4))}
            </h3>
          )
        }
        if (line.startsWith('#### ')) {
          return (
            <h4
              key={idx}
              className="pt-1.5 text-sm font-bold text-[#9E4B16]"
            >
              {renderInline(line.slice(5))}
            </h4>
          )
        }
        if (line.startsWith('## ')) {
          return (
            <h3
              key={idx}
              className="pt-2 text-base font-bold text-[#2E211B]"
            >
              {renderInline(line.slice(3))}
            </h3>
          )
        }
        if (/^[-*]\s+/.test(line)) {
          return (
            <div key={idx} className="flex gap-2 pl-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#9E4B16]" />
              <div>{renderInline(line.replace(/^[-*]\s+/, ''))}</div>
            </div>
          )
        }
        if (/^\d+\.\s+/.test(line)) {
          const match = line.match(/^(\d+\.)\s+(.*)$/)
          return (
            <div key={idx} className="flex gap-2 pl-1">
              <span className="shrink-0 font-semibold text-[#9E4B16]">
                {match?.[1]}
              </span>
              <div>{renderInline(match?.[2] ?? line)}</div>
            </div>
          )
        }
        return <p key={idx}>{renderInline(line)}</p>
      })}
    </div>
  )
}

export default function AdminConsoleView() {
  const [activeTab, setActiveTab] = useState<AdminTab>('feeds')

  // Overview state
  const [overview, setOverview] = useState<OverviewApiResponse | null>(null)
  const [loadingOverview, setLoadingOverview] = useState(true)
  const [overviewError, setOverviewError] = useState<string | null>(null)

  // Global status banner
  const [banner, setBanner] = useState<{
    kind: 'success' | 'error'
    text: string
  } | null>(null)

  // Feed config drafts & saving/syncing state
  const [drafts, setDrafts] = useState<Record<string, ConfigDraft>>({})
  const [savingSource, setSavingSource] = useState<FeedSourceId | null>(null)
  const [syncingSource, setSyncingSource] = useState<string | null>(null)

  // Venues moderation state
  const [venueFilter, setVenueFilter] = useState<'needs-review' | 'verified' | 'all'>(
    'needs-review',
  )
  const [venues, setVenues] = useState<AdminVenueRecord[]>([])
  const [loadingVenues, setLoadingVenues] = useState(false)
  const [editingVenueId, setEditingVenueId] = useState<number | null>(null)
  const [venueDraft, setVenueDraft] = useState<VenueDraft | null>(null)
  const [savingVenueId, setSavingVenueId] = useState<number | null>(null)
  const [venueEditError, setVenueEditError] = useState<string | null>(null)

  // Events moderation state
  const [eventQueryInput, setEventQueryInput] = useState('')
  const [eventQueryApplied, setEventQueryApplied] = useState('')
  const [showInactiveEvents, setShowInactiveEvents] = useState(true)
  const [moderationEvents, setModerationEvents] = useState<
    AdminEventModerationRecord[]
  >([])
  const [loadingModerationEvents, setLoadingModerationEvents] = useState(false)
  const [moderatingEventId, setModeratingEventId] = useState<string | null>(null)

  // Gemini troubleshooting state
  const [question, setQuestion] = useState('')
  const [askingAssistant, setAskingAssistant] = useState(false)
  const [diagnoseError, setDiagnoseError] = useState<string | null>(null)
  const [diagnoseResult, setDiagnoseResult] =
    useState<DiagnoseApiResponse | null>(null)
  const [copiedAnswer, setCopiedAnswer] = useState(false)

  // Comparison state (Seurakunnat vs. Karo EventPulse)
  const [compareV2, setCompareV2] = useState<EventsApiResponse | null>(null)
  const [compareLegacy, setCompareLegacy] =
    useState<LegacyEventsResponse | null>(null)
  const [loadingCompare, setLoadingCompare] = useState(false)
  const [compareError, setCompareError] = useState<string | null>(null)
  const [copiedCompare, setCopiedCompare] = useState(false)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true)
    setOverviewError(null)
    try {
      const res = await fetch('/api/akocoreproto-antigravity/tuki/overview', {
        cache: 'no-store',
      })
      const json = (await res.json()) as OverviewApiResponse
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`)
      }
      setOverview(json)
      const nextDrafts: Record<string, ConfigDraft> = {}
      for (const cfg of json.configs) {
        nextDrafts[cfg.source] = toConfigDraft(cfg)
      }
      setDrafts(nextDrafts)
      setVenues(json.venuesNeedingReview)
      setModerationEvents(json.eventsSample)
    } catch (err) {
      setOverviewError(
        err instanceof Error
          ? err.message
          : 'Ylläpitokonsolin tilannekuvan lataus epäonnistui.',
      )
    } finally {
      setLoadingOverview(false)
    }
  }, [])

  useEffect(() => {
    void loadOverview()
  }, [loadOverview])

  const loadVenues = useCallback(
    async (filter: 'needs-review' | 'verified' | 'all') => {
      setLoadingVenues(true)
      try {
        const res = await fetch(
          `/api/akocoreproto-antigravity/tuki/venues?filter=${encodeURIComponent(filter)}&limit=80`,
          { cache: 'no-store' },
        )
        const json = (await res.json()) as {
          venues?: AdminVenueRecord[]
          error?: string
        }
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`)
        setVenues(json.venues ?? [])
      } catch (err) {
        setBanner({
          kind: 'error',
          text:
            err instanceof Error
              ? `Paikkojen lataus epäonnistui: ${err.message}`
              : 'Paikkojen lataus epäonnistui.',
        })
      } finally {
        setLoadingVenues(false)
      }
    },
    [],
  )

  const loadModerationEvents = useCallback(
    async (q: string, includeInactive: boolean) => {
      setLoadingModerationEvents(true)
      try {
        const params = new URLSearchParams()
        if (q.trim()) params.set('q', q.trim())
        params.set('includeInactive', includeInactive ? 'true' : 'false')
        params.set('limit', '60')
        const res = await fetch(
          `/api/akocoreproto-antigravity/tuki/events?${params.toString()}`,
          { cache: 'no-store' },
        )
        const json = (await res.json()) as {
          events?: AdminEventModerationRecord[]
          error?: string
        }
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`)
        setModerationEvents(json.events ?? [])
      } catch (err) {
        setBanner({
          kind: 'error',
          text:
            err instanceof Error
              ? `Tapahtumien lataus epäonnistui: ${err.message}`
              : 'Tapahtumien lataus epäonnistui.',
        })
      } finally {
        setLoadingModerationEvents(false)
      }
    },
    [],
  )

  const loadComparison = useCallback(async () => {
    setLoadingCompare(true)
    setCompareError(null)
    try {
      const [v2Res, legacyRes] = await Promise.all([
        fetch('/api/akocoreproto-antigravity/events?limit=350', {
          cache: 'no-store',
        }),
        fetch('/api/events', { cache: 'no-store' }),
      ])
      const v2Json = (await v2Res.json()) as EventsApiResponse & {
        error?: string
      }
      const legacyJson = (await legacyRes.json()) as LegacyEventsResponse & {
        error?: string
      }
      if (!v2Res.ok) {
        throw new Error(v2Json.error || `Postgres v2 HTTP ${v2Res.status}`)
      }
      if (!legacyRes.ok) {
        throw new Error(
          legacyJson.error || `Vanha /api/events HTTP ${legacyRes.status}`,
        )
      }
      setCompareV2(v2Json)
      setCompareLegacy(legacyJson)
    } catch (err) {
      setCompareError(
        err instanceof Error
          ? err.message
          : 'Vertailutietojen lataus epäonnistui.',
      )
    } finally {
      setLoadingCompare(false)
    }
  }, [])

  const openTab = (tab: AdminTab) => {
    setActiveTab(tab)
    if (tab === 'compare' && !compareV2 && !loadingCompare) {
      void loadComparison()
    }
  }

  const updateDraftField = <K extends keyof ConfigDraft>(
    source: FeedSourceId,
    field: K,
    value: ConfigDraft[K],
  ) => {
    setDrafts((prev) => {
      const current = prev[source]
      if (!current) return prev
      return {
        ...prev,
        [source]: {
          ...current,
          [field]: value,
        },
      }
    })
  }

  const handleSaveConfig = async (source: FeedSourceId) => {
    const draft = drafts[source]
    if (!draft) return
    setSavingSource(source)
    setBanner(null)
    try {
      const extraExcludeKeywords = draft.extraExcludeKeywordsText
        .split(/[,\n]+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2)

      const res = await fetch('/api/akocoreproto-antigravity/tuki/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source,
          enabled: draft.enabled,
          timeoutMs: Number(draft.timeoutMs),
          pageSize: Number(draft.pageSize),
          maxPages: Number(draft.maxPages),
          includeGeneralFallback: draft.includeGeneralFallback,
          physicalPlacesOnly: draft.physicalPlacesOnly,
          genaiEnabled: draft.genaiEnabled,
          extraExcludeKeywords,
          notes: draft.notes.trim() || null,
        }),
      })
      const json = (await res.json()) as {
        ok?: boolean
        config?: FeedConfigRecord
        error?: string
      }
      if (!res.ok || !json.config) {
        throw new Error(json.error || `HTTP ${res.status}`)
      }
      setBanner({
        kind: 'success',
        text: `Lähteen "${source}" asetukset tallennettu tietokantaan. Aja synkronointi, jotta uudet asetukset tulevat heti voimaan.`,
      })
      await loadOverview()
    } catch (err) {
      setBanner({
        kind: 'error',
        text:
          err instanceof Error
            ? `Asetusten tallennus epäonnistui: ${err.message}`
            : 'Asetusten tallennus epäonnistui.',
      })
    } finally {
      setSavingSource(null)
    }
  }

  const handleSync = async (source?: FeedSourceId) => {
    const key = source ?? 'all'
    setSyncingSource(key)
    setBanner(null)
    try {
      const url = source
        ? `/api/akocoreproto-antigravity/feeds/sync?source=${encodeURIComponent(source)}`
        : '/api/akocoreproto-antigravity/feeds/sync'
      const res = await fetch(url, { method: 'POST', cache: 'no-store' })
      const json = (await res.json()) as {
        ok?: boolean
        durationMs?: number
        totals?: { upsertedCount: number; filteredCount: number }
        run?: { upsertedCount: number; filteredCount: number; status: string }
        error?: string
      }
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`)
      }
      const summaryText = source
        ? `Lähde "${source}" synkronoitu (${json.run?.upsertedCount ?? 0} riviä tallennettu, tila: ${json.run?.status ?? 'ok'}).`
        : `Kaikki käytössä olevat syötteet synkronoitu (${json.totals?.upsertedCount ?? 0} riviä tallennettu, ${json.durationMs ?? 0} ms).`
      setBanner({ kind: 'success', text: summaryText })
      await loadOverview()
      if (compareV2) {
        void loadComparison()
      }
    } catch (err) {
      setBanner({
        kind: 'error',
        text:
          err instanceof Error
            ? `Synkronointi epäonnistui: ${err.message}`
            : 'Synkronointi epäonnistui.',
      })
    } finally {
      setSyncingSource(null)
    }
  }

  const startVenueEdit = (venue: AdminVenueRecord) => {
    setEditingVenueId(venue.id)
    setVenueEditError(null)
    setVenueDraft({
      name: venue.name,
      streetAddress: venue.streetAddress ?? '',
      postalCode: venue.postalCode ?? '',
      municipality: venue.municipality ?? 'Helsinki',
      district: venue.district ?? '',
      lat: venue.lat !== null ? String(venue.lat) : '',
      lon: venue.lon !== null ? String(venue.lon) : '',
    })
  }

  const handleSaveVenue = async (venueId: number) => {
    if (!venueDraft) return
    setSavingVenueId(venueId)
    setVenueEditError(null)
    try {
      const res = await fetch('/api/akocoreproto-antigravity/tuki/venues', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: venueId,
          name: venueDraft.name.trim(),
          streetAddress: venueDraft.streetAddress.trim() || null,
          postalCode: venueDraft.postalCode.trim() || null,
          municipality: venueDraft.municipality.trim() || null,
          district: venueDraft.district.trim() || null,
          lat: venueDraft.lat.trim() === '' ? null : venueDraft.lat.trim(),
          lon: venueDraft.lon.trim() === '' ? null : venueDraft.lon.trim(),
          verifiedManually: true,
        }),
      })
      const json = (await res.json()) as {
        ok?: boolean
        venue?: AdminVenueRecord
        error?: string
      }
      if (!res.ok || !json.venue) {
        throw new Error(json.error || `HTTP ${res.status}`)
      }
      setEditingVenueId(null)
      setVenueDraft(null)
      setBanner({
        kind: 'success',
        text: `Paikka "${json.venue.name}" tallennettu ja merkitty käsin varmennetuksi (${json.venue.geoConfidence}).`,
      })
      await Promise.all([loadVenues(venueFilter), loadOverview()])
    } catch (err) {
      setVenueEditError(
        err instanceof Error
          ? err.message
          : 'Paikan tallennus epäonnistui.',
      )
    } finally {
      setSavingVenueId(null)
    }
  }

  const handleModerateEvent = async (
    event: AdminEventModerationRecord,
    patch: { isActive?: boolean; contentCategory?: ContentCategory },
  ) => {
    setModeratingEventId(event.id)
    setBanner(null)
    try {
      const reason =
        patch.contentCategory !== undefined
          ? `Tukihenkilön tekemä kategoriakorjaus (${patch.contentCategory})`
          : patch.isActive === false
            ? 'Tukihenkilö piilotti tapahtuman ylläpitokonsolissa'
            : 'Tukihenkilö palautti tapahtuman näkyviin'

      const res = await fetch('/api/akocoreproto-antigravity/tuki/events', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: event.id,
          ...patch,
          reason,
        }),
      })
      const json = (await res.json()) as {
        ok?: boolean
        event?: AdminEventModerationRecord
        error?: string
      }
      if (!res.ok || !json.event) {
        throw new Error(json.error || `HTTP ${res.status}`)
      }
      setModerationEvents((prev) =>
        prev.map((item) => (item.id === event.id ? json.event! : item)),
      )
      setBanner({
        kind: 'success',
        text: `Tapahtuma "${event.title}" päivitetty.`,
      })
      void loadOverview()
    } catch (err) {
      setBanner({
        kind: 'error',
        text:
          err instanceof Error
            ? `Moderointi epäonnistui: ${err.message}`
            : 'Moderointi epäonnistui.',
      })
    } finally {
      setModeratingEventId(null)
    }
  }

  const handleAskAssistant = async (overrideQuestion?: string) => {
    const q = (overrideQuestion ?? question).trim()
    if (!q || q.length < 3) {
      setDiagnoseError('Kirjoita kysymys tai valitse valmis pikakysymys.')
      return
    }
    if (overrideQuestion) {
      setQuestion(overrideQuestion)
    }
    setAskingAssistant(true)
    setDiagnoseError(null)
    try {
      const res = await fetch('/api/akocoreproto-antigravity/tuki/diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q }),
      })
      const json = (await res.json()) as DiagnoseApiResponse
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`)
      }
      setDiagnoseResult(json)
    } catch (err) {
      setDiagnoseError(
        err instanceof Error
          ? err.message
          : 'Vianselvitysapurin kutsu epäonnistui.',
      )
    } finally {
      setAskingAssistant(false)
    }
  }

  const copyText = async (
    text: string,
    onCopied: (value: boolean) => void,
  ) => {
    if (!text) return
    let ok = false
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text)
        ok = true
      } catch {
        ok = false
      }
    }
    if (!ok) {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      try {
        ok = document.execCommand('copy')
      } finally {
        document.body.removeChild(textarea)
      }
    }
    if (ok) {
      onCopied(true)
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
      copyTimerRef.current = window.setTimeout(() => {
        onCopied(false)
        copyTimerRef.current = null
      }, 2000)
    }
  }

  // Seurakunnat vs. Karo EventPulse 1:1 comparison
  const karoComparison = useMemo(() => {
    if (!compareV2 || !compareLegacy?.events) return null
    const karoEvents = compareLegacy.events.filter(
      (evt) => evt.source === 'karo-eventpulse-feed',
    )
    const seurakunnatEvents = compareV2.events.filter(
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
    const beyond7d = rows.filter(
      (r) => r.matchKind === 'beyond-7d-window',
    ).length
    const withDist = rows.filter((r) => r.distanceMeters !== null)
    const maxDistanceMeters =
      withDist.length > 0
        ? Math.max(...withDist.map((r) => r.distanceMeters as number))
        : null

    return {
      rows,
      totalKaro: karoEvents.length,
      totalSeurakunnat: seurakunnatEvents.length,
      seurakunnatByCity,
      exactMatches,
      seriesMatches,
      beyond7d,
      maxDistanceMeters,
    }
  }, [compareV2, compareLegacy])

  const buildCompareReport = useCallback((): string => {
    if (!karoComparison || !compareV2 || !compareLegacy) return ''
    const lines: string[] = [
      '# Ylläpitokonsoli: Seurakunnat (v2) vs. Karon EventPulse',
      '',
      `- **Aikaleima:** ${formatDateTimeFi(new Date().toISOString())}`,
      `- **Seurakunnat (Postgres v2):** ${karoComparison.totalSeurakunnat} tapahtumaa (Helsinki ${karoComparison.seurakunnatByCity.Helsinki ?? 0}, Espoo ${karoComparison.seurakunnatByCity.Espoo ?? 0}, Vantaa ${karoComparison.seurakunnatByCity.Vantaa ?? 0}, Kauniainen ${karoComparison.seurakunnatByCity.Kauniainen ?? 0})`,
      `- **EventPulse (Karo benchmark):** ${karoComparison.totalKaro} tapahtumaa`,
      `- **1:1 osumat:** ${karoComparison.exactMatches} | **Sarjaosumat:** ${karoComparison.seriesMatches} | **Yli 7 pv ikkuna:** ${karoComparison.beyond7d}`,
      `- **Suurin koordinaattiero:** ${karoComparison.maxDistanceMeters !== null ? `${karoComparison.maxDistanceMeters} m` : '—'}`,
      '',
      '| Karon tapahtuma | Päivä | Tila | Paikka (v2) | Ero (m) |',
      '| :--- | :--- | :--- | :--- | ---: |',
      ...karoComparison.rows.map((r) => {
        const status =
          r.matchKind === 'exact-1to1'
            ? '1:1 osuma'
            : r.matchKind === 'series-match'
              ? 'Sarjaosuma'
              : r.matchKind === 'beyond-7d-window'
                ? 'Yli 7 pv ikkuna'
                : 'Puuttuu'
        const dist =
          r.distanceMeters !== null ? `${r.distanceMeters} m` : '—'
        return `| ${r.karo.title} | ${toHelsinkiDateKey(r.karo.startDate) || '—'} | ${status} | ${r.matched?.venue.name ?? '—'} | ${dist} |`
      }),
    ]
    return lines.join('\n')
  }, [karoComparison, compareV2, compareLegacy])

  const health = overview?.health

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
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
                Tukihenkilön ylläpitokonsoli v1
              </span>
              {health?.generatedAt && (
                <span className="text-xs text-stone-600">
                  Tilannekuva: {formatDateTimeFi(health.generatedAt)}
                </span>
              )}
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#2E211B] sm:text-3xl">
              Tapahtumat &amp; Kohtaamispaikat — Ylläpito
            </h1>
            <p className="mt-1 max-w-3xl text-sm text-stone-700">
              Hallitse tietosyötteiden asetuksia, varmenna paikkojen osoitteet ja
              koordinaatit, moderoi tapahtumia, vertaa Seurakunnat-syötettä Karon
              EventPulse-vertailuaineistoon ja kysy ohjeita Gemini-tukiapurilta
              ilman koodaamista.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSync()}
              disabled={syncingSource !== null}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#9E4B16] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#823c10] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B16] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${syncingSource === 'all' ? 'animate-spin' : ''}`}
                strokeWidth={2}
              />
              {syncingSource === 'all'
                ? 'Synkronoidaan…'
                : 'Synkronoi kaikki'}
            </button>

            <button
              type="button"
              onClick={() => void loadOverview()}
              disabled={loadingOverview}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-[#2E211B] transition hover:bg-stone-100 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B16] disabled:opacity-60"
            >
              <Database className="h-4 w-4 text-stone-600" strokeWidth={2} />
              Päivitä
            </button>

            <Link
              href="/akocoreproto-antigravity"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-[#2E211B] transition hover:bg-stone-100 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B16]"
            >
              <ArrowLeft className="h-4 w-4 text-stone-600" strokeWidth={2} />
              Vertailunäkymä
            </Link>
          </div>
        </div>

        {/* Ilmoitusbanneri */}
        {banner && (
          <div
            role="status"
            className={`mt-4 flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium ${
              banner.kind === 'success'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-rose-300 bg-rose-50 text-rose-900'
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="shrink-0 text-xs underline"
            >
              Sulje
            </button>
          </div>
        )}

        {overviewError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900"
          >
            Tilannekuvan lataus epäonnistui: {overviewError}
          </div>
        )}

        {/* Tilannekuvakortit */}
        {health && (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-stone-200 bg-white p-3.5">
                <div className="text-xs font-semibold tracking-wide text-stone-500 uppercase">
                  Aktiiviset tapahtumat
                </div>
                <div className="mt-1 text-2xl font-bold text-[#2E211B]">
                  {health.activeEventsTotal}
                </div>
                <div className="mt-1 text-xs text-stone-600">
                  LE {health.countsBySource['linked-events']} · Lähellä{' '}
                  {health.countsBySource.lahella} · Seurakunnat{' '}
                  {health.countsBySource.seurakunnat}
                </div>
              </div>

              <div className="rounded-xl border border-stone-200 bg-white p-3.5">
                <div className="text-xs font-semibold tracking-wide text-stone-500 uppercase">
                  Paikkojen geo-laatu
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-emerald-800">
                    {health.venueGeoCounts.exact}
                  </span>
                  <span className="text-xs text-stone-600">tarkkaa</span>
                </div>
                <div className="mt-1 text-xs text-stone-600">
                  Fallback {health.venueGeoCounts.municipalityFallback} ·
                  Vahvistamaton {health.venueGeoCounts.unverified} · Käsin{' '}
                  {health.venueGeoCounts.verifiedManually}
                </div>
              </div>

              <div className="rounded-xl border border-stone-200 bg-white p-3.5">
                <div className="text-xs font-semibold tracking-wide text-stone-500 uppercase">
                  Sisältökategoriat
                </div>
                <div className="mt-1 text-sm font-semibold text-[#2E211B]">
                  Perhe &amp; harrastus:{' '}
                  {health.countsByCategory['perhe-ja-harrastus']}
                </div>
                <div className="mt-0.5 text-sm font-semibold text-indigo-900">
                  Tuki &amp; mielenterveys:{' '}
                  {health.countsByCategory['tuki-ja-mielenterveys']}
                </div>
                <div className="mt-1 text-xs text-stone-500">
                  Piilotetut / päättyneet: {health.hiddenOrExpiredEventsTotal}
                </div>
              </div>

              <div className="rounded-xl border border-stone-200 bg-white p-3.5">
                <div className="text-xs font-semibold tracking-wide text-stone-500 uppercase">
                  Gemini-tuki &amp; luokittelu
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold">
                  {health.geminiApiKeyConfigured ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                      <span className="text-emerald-900">API-avain käytössä</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-4 w-4 text-amber-700" />
                      <span className="text-amber-900">Varatila (ei avainta)</span>
                    </>
                  )}
                </div>
                <div className="mt-1 text-xs text-stone-600">
                  Oletusmalli:{' '}
                  <code className="rounded bg-stone-100 px-1">
                    {health.geminiClassifierModel}
                  </code>
                </div>
              </div>
            </div>

            {/* Hälytykset */}
            {health.alerts.length > 0 && (
              <div className="mt-3 space-y-2">
                {health.alerts.map((alert, idx) => (
                  <div
                    key={idx}
                    className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                      alert.severity === 'error'
                        ? 'border-rose-300 bg-rose-50 text-rose-950'
                        : alert.severity === 'warning'
                          ? 'border-amber-300 bg-amber-50 text-amber-950'
                          : 'border-emerald-300 bg-emerald-50 text-emerald-950'
                    }`}
                  >
                    {alert.severity === 'error' ? (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
                    ) : alert.severity === 'warning' ? (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                    )}
                    <div>
                      <span className="font-semibold">{alert.title}: </span>
                      <span>{alert.detail}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </header>

      {/* Välilehdet */}
      <nav
        aria-label="Ylläpitokonsolin välilehdet"
        className="mt-5 flex flex-wrap items-center gap-2"
      >
        <button
          type="button"
          onClick={() => openTab('feeds')}
          aria-current={activeTab === 'feeds' ? 'page' : undefined}
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B16] ${
            activeTab === 'feeds'
              ? 'border-[#2E211B] bg-[#2E211B] text-white'
              : 'border-stone-300 bg-white text-[#2E211B] hover:bg-stone-100'
          }`}
        >
          <Settings2 className="h-4 w-4" strokeWidth={2} />
          Syötteet &amp; asetukset
        </button>

        <button
          type="button"
          onClick={() => openTab('moderation')}
          aria-current={activeTab === 'moderation' ? 'page' : undefined}
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B16] ${
            activeTab === 'moderation'
              ? 'border-[#2E211B] bg-[#2E211B] text-white'
              : 'border-stone-300 bg-white text-[#2E211B] hover:bg-stone-100'
          }`}
        >
          <MapPin className="h-4 w-4" strokeWidth={2} />
          Paikat &amp; moderointi
          {health &&
            health.venueGeoCounts.municipalityFallback +
              health.venueGeoCounts.unverified >
              0 && (
              <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs font-bold text-white">
                {health.venueGeoCounts.municipalityFallback +
                  health.venueGeoCounts.unverified}
              </span>
            )}
        </button>

        <button
          type="button"
          onClick={() => openTab('troubleshoot')}
          aria-current={activeTab === 'troubleshoot' ? 'page' : undefined}
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B16] ${
            activeTab === 'troubleshoot'
              ? 'border-[#2E211B] bg-[#2E211B] text-white'
              : 'border-stone-300 bg-white text-[#2E211B] hover:bg-stone-100'
          }`}
        >
          <Wrench className="h-4 w-4" strokeWidth={2} />
          Vianselvitys &amp; Gemini-tuki
        </button>

        <button
          type="button"
          onClick={() => openTab('compare')}
          aria-current={activeTab === 'compare' ? 'page' : undefined}
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B16] ${
            activeTab === 'compare'
              ? 'border-[#2E211B] bg-[#2E211B] text-white'
              : 'border-stone-300 bg-white text-[#2E211B] hover:bg-stone-100'
          }`}
        >
          <GitCompare className="h-4 w-4" strokeWidth={2} />
          Seurakunnat vs. EventPulse
        </button>
      </nav>

      {/* VÄLILEHTI 1: SYÖTTEET & ASETUKSET */}
      {activeTab === 'feeds' && (
        <section className="mt-5 space-y-6">
          <div className="rounded-2xl border border-stone-300 bg-white p-5 shadow-xs">
            <h2 className="text-lg font-bold text-[#2E211B]">
              Tietolähteiden parametrit ja suodatuslogiikka
            </h2>
            <p className="mt-1 text-sm text-stone-600">
              Muutokset tallennetaan tietokannan{' '}
              <code className="rounded bg-stone-100 px-1 text-xs">
                ag_feed_configs
              </code>
              -tauluun ja tulevat voimaan heti seuraavassa synkronoinnissa.
              Paikkatieto- ja osoitevalidointi pysyy aina sääntöpohjaisena
              (tekoäly ei arvaa koordinaatteja).
            </p>

            {loadingOverview && !overview ? (
              <p className="mt-4 text-sm text-stone-600">
                Ladataan syöteasetuksia…
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                {(overview?.configs ?? []).map((cfg) => {
                  const draft = drafts[cfg.source]
                  if (!draft) return null
                  const meta = SOURCE_META[cfg.source]
                  const isSaving = savingSource === cfg.source
                  const isSyncing = syncingSource === cfg.source

                  return (
                    <article
                      key={cfg.source}
                      className="rounded-xl border border-stone-300 bg-[#F7F6F3]/70 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-[#2E211B]">
                              {meta.label}
                            </h3>
                            <SourcePill source={cfg.source} />
                            {!draft.enabled && (
                              <span className="rounded-full border border-stone-400 bg-stone-200 px-2 py-0.5 text-xs font-semibold text-stone-800">
                                Pois päältä
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-stone-600">
                            {meta.description}
                          </p>
                        </div>
                        <div className="text-xs text-stone-500">
                          Päivitetty: {formatDateTimeFi(cfg.updatedAt)}
                        </div>
                      </div>

                      {/* Kytkimet */}
                      <div className="mt-4 flex flex-wrap gap-4">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-[#2E211B]">
                          <input
                            type="checkbox"
                            checked={draft.enabled}
                            onChange={(e) =>
                              updateDraftField(
                                cfg.source,
                                'enabled',
                                e.target.checked,
                              )
                            }
                            className="h-4 w-4 rounded border-stone-400 accent-[#9E4B16]"
                          />
                          Syöte käytössä (mukana yhteissynkronoinnissa)
                        </label>

                        <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-[#2E211B]">
                          <input
                            type="checkbox"
                            checked={draft.genaiEnabled}
                            onChange={(e) =>
                              updateDraftField(
                                cfg.source,
                                'genaiEnabled',
                                e.target.checked,
                              )
                            }
                            className="h-4 w-4 rounded border-stone-400 accent-[#9E4B16]"
                          />
                          Gemini-luokittelu harmaan alueen tapahtumille
                        </label>

                        {cfg.source === 'linked-events' && (
                          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-[#2E211B]">
                            <input
                              type="checkbox"
                              checked={draft.includeGeneralFallback}
                              onChange={(e) =>
                                updateDraftField(
                                  cfg.source,
                                  'includeGeneralFallback',
                                  e.target.checked,
                                )
                              }
                              className="h-4 w-4 rounded border-stone-400 accent-[#9E4B16]"
                            />
                            Yleinen täydennyshaku (jos avainsanahaku tuottaa vähän)
                          </label>
                        )}

                        {cfg.source === 'lahella' && (
                          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-[#2E211B]">
                            <input
                              type="checkbox"
                              checked={draft.physicalPlacesOnly}
                              onChange={(e) =>
                                updateDraftField(
                                  cfg.source,
                                  'physicalPlacesOnly',
                                  e.target.checked,
                                )
                              }
                              className="h-4 w-4 rounded border-stone-400 accent-[#9E4B16]"
                            />
                            Vain fyysiset kohtaamispaikat (ei pelkkiä etäpalveluja)
                          </label>
                        )}
                      </div>

                      {/* Numeroparametrit */}
                      <div className="mt-4 grid gap-3 sm:grid-cols-3">
                        <label className="block text-xs font-semibold text-stone-700">
                          Aikakatkaisu (ms, 2000–60000)
                          <input
                            type="number"
                            min={2000}
                            max={60000}
                            step={500}
                            value={draft.timeoutMs}
                            onChange={(e) =>
                              updateDraftField(
                                cfg.source,
                                'timeoutMs',
                                e.target.value,
                              )
                            }
                            className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-normal text-[#2E211B] focus:border-[#9E4B16]"
                          />
                        </label>

                        <label className="block text-xs font-semibold text-stone-700">
                          Sivukoko (10–100)
                          <input
                            type="number"
                            min={10}
                            max={100}
                            step={5}
                            value={draft.pageSize}
                            onChange={(e) =>
                              updateDraftField(
                                cfg.source,
                                'pageSize',
                                e.target.value,
                              )
                            }
                            className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-normal text-[#2E211B] focus:border-[#9E4B16]"
                          />
                        </label>

                        <label className="block text-xs font-semibold text-stone-700">
                          Enimmäissivut / haku (1–20)
                          <input
                            type="number"
                            min={1}
                            max={20}
                            step={1}
                            value={draft.maxPages}
                            onChange={(e) =>
                              updateDraftField(
                                cfg.source,
                                'maxPages',
                                e.target.value,
                              )
                            }
                            className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-normal text-[#2E211B] focus:border-[#9E4B16]"
                          />
                        </label>
                      </div>

                      {/* Estosanat & muistiinpano */}
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <label className="block text-xs font-semibold text-stone-700">
                          Ylläpitäjän estosanat (pilkulla erotettuna)
                          <input
                            type="text"
                            value={draft.extraExcludeKeywordsText}
                            onChange={(e) =>
                              updateDraftField(
                                cfg.source,
                                'extraExcludeKeywordsText',
                                e.target.value,
                              )
                            }
                            placeholder="esim. k-18, seniorikerho, mainos"
                            className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-normal text-[#2E211B] placeholder:text-stone-400 focus:border-[#9E4B16]"
                          />
                        </label>

                        <label className="block text-xs font-semibold text-stone-700">
                          Ylläpitäjän muistiinpano
                          <input
                            type="text"
                            value={draft.notes}
                            onChange={(e) =>
                              updateDraftField(
                                cfg.source,
                                'notes',
                                e.target.value,
                              )
                            }
                            placeholder="Miksi asetusta muutettiin tai mihin kiinnittää huomiota"
                            className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-normal text-[#2E211B] placeholder:text-stone-400 focus:border-[#9E4B16]"
                          />
                        </label>
                      </div>

                      {/* Toiminnot */}
                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSaveConfig(cfg.source)}
                          disabled={isSaving}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#2E211B] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#46332a] disabled:opacity-60"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {isSaving ? 'Tallennetaan…' : 'Tallenna asetukset'}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleSync(cfg.source)}
                          disabled={syncingSource !== null}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#9E4B16] bg-white px-3.5 py-2 text-xs font-semibold text-[#9E4B16] transition hover:bg-[#9E4B16]/10 disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                          />
                          {isSyncing
                            ? 'Synkronoidaan…'
                            : 'Synkronoi tämä lähde nyt'}
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </div>

          {/* Synkronointihistoria */}
          <div className="rounded-2xl border border-stone-300 bg-white p-5 shadow-xs">
            <h2 className="text-lg font-bold text-[#2E211B]">
              Viimeisimmät synkronointiajot (ag_sync_runs)
            </h2>
            <div role="region" aria-label="Vieritettävä taulukko" tabIndex={0} className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <caption className="sr-only">Viimeisimmät synkronointiajot</caption>
                <thead>
                  <tr className="border-b border-stone-200 text-[#574941]">
                    <th scope="col" className="py-2 pr-3 font-semibold">Aika</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Lähde</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Tila</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Raaka</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">
                      Hyväksytty
                    </th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">
                      Tallennettu
                    </th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Kesto</th>
                    <th scope="col" className="py-2 font-semibold">Virhe / huomio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {(overview?.recentRuns ?? []).map((run) => (
                    <tr key={run.runId} className="hover:bg-stone-50">
                      <td className="py-2 pr-3 whitespace-nowrap text-stone-700">
                        {formatDateTimeFi(run.fetchedAt)}
                      </td>
                      <td className="py-2 pr-3">
                        <SourcePill source={run.source} />
                      </td>
                      <td className="py-2 pr-3">
                        <StatusBadge status={run.status} />
                      </td>
                      <td className="py-2 pr-3 text-right font-mono">
                        {run.rawCount}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono">
                        {run.filteredCount}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono font-semibold">
                        {run.upsertedCount}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono text-stone-600">
                        {run.durationMs} ms
                      </td>
                      <td className="py-2 text-rose-800">
                        {run.error ? run.error : '—'}
                      </td>
                    </tr>
                  ))}
                  {(overview?.recentRuns?.length ?? 0) === 0 && (
                    <tr>
                      <td
                        colSpan={8}
                        className="py-4 text-center text-stone-500"
                      >
                        Ei vielä tallennettuja synkronointiajoja.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* VÄLILEHTI 2: PAIKAT & MODEROINTI */}
      {activeTab === 'moderation' && (
        <section className="mt-5 space-y-6">
          {/* Osa A: Paikkojen varmennus */}
          <div className="rounded-2xl border border-stone-300 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#2E211B]">
                  Paikkojen sijaintitarkistus ja käsin varmentaminen
                </h2>
                <p className="mt-1 text-sm text-stone-600">
                  Kun syöte ei anna tarkkoja koordinaatteja tai ne osuvat väärän
                  kunnan alueelle, voit korjata virallisen osoitteen ja
                  koordinaatit täällä. Järjestelmä tarkistaa aina, että
                  koordinaatit ovat pääkaupunkiseudun ja valitun kunnan rajojen
                  sisällä.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['needs-review', 'Tarkistettavat'],
                    ['verified', 'Käsin varmennetut'],
                    ['all', 'Kaikki paikat'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setVenueFilter(value)
                      void loadVenues(value)
                    }}
                    className={`min-h-10 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      venueFilter === value
                        ? 'border-[#9E4B16] bg-[#9E4B16] text-white'
                        : 'border-stone-300 bg-white text-[#2E211B] hover:bg-stone-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {loadingVenues ? (
              <p className="mt-4 text-sm text-stone-600">Ladataan paikkoja…</p>
            ) : venues.length === 0 ? (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                Ei paikkoja tässä suodattimessa. Kaikki näkyvät paikat ovat
                kunnossa!
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {venues.map((venue) => {
                  const isEditing = editingVenueId === venue.id && venueDraft
                  return (
                    <div
                      key={venue.id}
                      className="rounded-xl border border-stone-200 bg-[#F7F6F3]/60 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-[#2E211B]">
                              {venue.name}
                            </span>
                            <GeoBadge confidence={venue.geoConfidence} />
                            {venue.verifiedManually && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-900">
                                <ShieldCheck className="h-3 w-3" />
                                Käsin varmennettu
                              </span>
                            )}
                            <span className="text-xs text-stone-500">
                              {venue.activeEventCount} aktiivista tapahtumaa
                            </span>
                          </div>
                          <div className="mt-1 text-xs text-stone-700">
                            {[
                              venue.streetAddress,
                              venue.postalCode,
                              venue.municipality,
                              venue.district,
                            ]
                              .filter(Boolean)
                              .join(', ') || 'Osoitetieto puuttuu'}
                          </div>
                          <div className="mt-1 font-mono text-xs text-stone-500">
                            Koordinaatit:{' '}
                            {venue.lat !== null && venue.lon !== null
                              ? `${venue.lat.toFixed(5)}, ${venue.lon.toFixed(5)}`
                              : 'ei koordinaatteja'}
                          </div>
                        </div>

                        {!isEditing && (
                          <button
                            type="button"
                            onClick={() => startVenueEdit(venue)}
                            className="min-h-10 rounded-xl border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#2E211B] transition hover:bg-stone-100"
                          >
                            Muokkaa / varmenna
                          </button>
                        )}
                      </div>

                      {isEditing && venueDraft && (
                        <div className="mt-3 rounded-xl border border-stone-300 bg-white p-4">
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <label className="block text-xs font-semibold text-stone-700">
                              Paikan nimi
                              <input
                                type="text"
                                value={venueDraft.name}
                                onChange={(e) =>
                                  setVenueDraft({
                                    ...venueDraft,
                                    name: e.target.value,
                                  })
                                }
                                className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-normal"
                              />
                            </label>

                            <label className="block text-xs font-semibold text-stone-700">
                              Katuosoite
                              <input
                                type="text"
                                value={venueDraft.streetAddress}
                                onChange={(e) =>
                                  setVenueDraft({
                                    ...venueDraft,
                                    streetAddress: e.target.value,
                                  })
                                }
                                placeholder="esim. Mannerheimintie 10"
                                className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-normal"
                              />
                            </label>

                            <label className="block text-xs font-semibold text-stone-700">
                              Postinumero
                              <input
                                type="text"
                                value={venueDraft.postalCode}
                                onChange={(e) =>
                                  setVenueDraft({
                                    ...venueDraft,
                                    postalCode: e.target.value,
                                  })
                                }
                                placeholder="esim. 00100"
                                className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-normal"
                              />
                            </label>

                            <label className="block text-xs font-semibold text-stone-700">
                              Kunta (PKS)
                              <select
                                value={venueDraft.municipality}
                                onChange={(e) =>
                                  setVenueDraft({
                                    ...venueDraft,
                                    municipality: e.target.value,
                                  })
                                }
                                className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-normal"
                              >
                                {PKS_CITIES.map((city) => (
                                  <option key={city} value={city}>
                                    {city}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <label className="block text-xs font-semibold text-stone-700">
                              Leveysaste (lat, esim. 60.1719)
                              <input
                                type="text"
                                value={venueDraft.lat}
                                onChange={(e) =>
                                  setVenueDraft({
                                    ...venueDraft,
                                    lat: e.target.value,
                                  })
                                }
                                placeholder="60.xxxxx"
                                className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 px-3 py-1.5 font-mono text-sm font-normal"
                              />
                            </label>

                            <label className="block text-xs font-semibold text-stone-700">
                              Pituusaste (lon, esim. 24.9345)
                              <input
                                type="text"
                                value={venueDraft.lon}
                                onChange={(e) =>
                                  setVenueDraft({
                                    ...venueDraft,
                                    lon: e.target.value,
                                  })
                                }
                                placeholder="24.xxxxx"
                                className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 px-3 py-1.5 font-mono text-sm font-normal"
                              />
                            </label>
                          </div>

                          {venueEditError && (
                            <p
                              role="alert"
                              className="mt-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900"
                            >
                              {venueEditError}
                            </p>
                          )}

                          <div className="mt-3 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => void handleSaveVenue(venue.id)}
                              disabled={savingVenueId === venue.id}
                              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#9E4B16] px-4 py-2 text-xs font-semibold text-white hover:bg-[#823c10] disabled:opacity-60"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                              {savingVenueId === venue.id
                                ? 'Tallennetaan…'
                                : 'Tallenna & varmenna käsin'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingVenueId(null)
                                setVenueDraft(null)
                                setVenueEditError(null)
                              }}
                              className="min-h-10 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                            >
                              Peruuta
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Osa B: Tapahtumien moderointi */}
          <div className="rounded-2xl border border-stone-300 bg-white p-5 shadow-xs">
            <h2 className="text-lg font-bold text-[#2E211B]">
              Tapahtumien moderointi (kategoria &amp; näkyvyys)
            </h2>
            <p className="mt-1 text-sm text-stone-600">
              Voit siirtää yksittäisen tapahtuman kategoriasta toiseen
              (Perhe &amp; harrastus ↔ Tuki &amp; mielenterveys) tai piilottaa
              sopimattoman tapahtuman hausta.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                setEventQueryApplied(eventQueryInput)
                void loadModerationEvents(eventQueryInput, showInactiveEvents)
              }}
              className="mt-3 flex flex-wrap items-center gap-2"
            >
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-500" />
                <input
                  type="search"
                  value={eventQueryInput}
                  onChange={(e) => setEventQueryInput(e.target.value)}
                  placeholder="Hae tapahtumaa otsikolla, paikalla tai lähteellä…"
                  aria-label="Hae moderoitavia tapahtumia"
                  className="min-h-11 w-full rounded-xl border border-stone-300 bg-[#F7F6F3] py-2 pr-3 pl-9 text-sm focus:border-[#9E4B16] focus:bg-white"
                />
              </div>

              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-stone-300 bg-white px-3 text-xs font-medium text-stone-700">
                <input
                  type="checkbox"
                  checked={showInactiveEvents}
                  onChange={(e) => {
                    const next = e.target.checked
                    setShowInactiveEvents(next)
                    void loadModerationEvents(eventQueryApplied, next)
                  }}
                  className="h-4 w-4 accent-[#9E4B16]"
                />
                Näytä piilotetut
              </label>

              <button
                type="submit"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#2E211B] px-4 py-2 text-sm font-semibold text-white hover:bg-[#46332a]"
              >
                <Search className="h-4 w-4" />
                Hae
              </button>
            </form>

            {loadingModerationEvents ? (
              <p className="mt-4 text-sm text-stone-600">
                Ladataan tapahtumia…
              </p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {moderationEvents.map((evt) => {
                  const busy = moderatingEventId === evt.id
                  const nextCategory: ContentCategory =
                    evt.contentCategory === 'tuki-ja-mielenterveys'
                      ? 'perhe-ja-harrastus'
                      : 'tuki-ja-mielenterveys'
                  return (
                    <div
                      key={evt.id}
                      className={`rounded-xl border p-3.5 ${
                        evt.isActive
                          ? 'border-stone-200 bg-[#F7F6F3]/50'
                          : 'border-rose-200 bg-rose-50/60 opacity-85'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold text-[#2E211B]">
                              {evt.title}
                            </span>
                            <SourcePill source={evt.source} />
                            {evt.contentCategory === 'tuki-ja-mielenterveys' ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-300 bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-950">
                                <HeartHandshake className="h-3 w-3" />
                                Tuki &amp; mielenterveys
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-900">
                                Perhe &amp; harrastus
                              </span>
                            )}
                            {!evt.isActive && (
                              <span className="rounded-full border border-rose-300 bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-900">
                                Piilotettu
                              </span>
                            )}
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600">
                            <span>{formatDateTimeFi(evt.startTime)}</span>
                            <span>
                              {evt.venueName}
                              {evt.municipality ? ` (${evt.municipality})` : ''}
                            </span>
                            <span>
                              Luokittelu: <strong>{evt.classificationMethod}</strong>
                              {evt.classificationReason
                                ? ` — ${evt.classificationReason}`
                                : ''}
                            </span>
                          </div>

                          {evt.source === 'lahella' && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-violet-900">
                              <span className="font-semibold">
                                Lähde: Lähellä.fi
                              </span>
                              <a
                                href={buildLahellaAttributionUrl(evt.id)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 underline hover:text-violet-700"
                              >
                                Avaa Lähellä.fi-palvelussa
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleModerateEvent(evt, {
                                contentCategory: nextCategory,
                              })
                            }
                            className="min-h-9 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-[#2E211B] hover:bg-stone-100 disabled:opacity-50"
                          >
                            {evt.contentCategory === 'tuki-ja-mielenterveys'
                              ? '→ Perhe & harrastus'
                              : '→ Tuki & mielenterveys'}
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleModerateEvent(evt, {
                                isActive: !evt.isActive,
                              })
                            }
                            className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold disabled:opacity-50 ${
                              evt.isActive
                                ? 'border-rose-300 bg-white text-rose-800 hover:bg-rose-50'
                                : 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                            }`}
                          >
                            {evt.isActive ? (
                              <>
                                <EyeOff className="h-3.5 w-3.5" />
                                Piilota
                              </>
                            ) : (
                              <>
                                <Eye className="h-3.5 w-3.5" />
                                Palauta
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
                {moderationEvents.length === 0 && (
                  <p className="py-4 text-center text-sm text-stone-500">
                    Hakuehdoilla ei löytynyt tapahtumia.
                  </p>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* VÄLILEHTI 3: VIANSELVITYS & GEMINI-TUKI */}
      {activeTab === 'troubleshoot' && (
        <section className="mt-5 grid gap-5 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <div className="rounded-2xl border border-stone-300 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-2">
                <Bot className="h-5 w-5 text-[#9E4B16]" />
                <h2 className="text-lg font-bold text-[#2E211B]">
                  Kysy ratkaisua Gemini-tukiapurilta
                </h2>
              </div>
              <p className="mt-1 text-sm text-stone-600">
                Tukiapuri saa automaattisesti tämänhetkisen tilannekuvan
                (tapahtumamäärät, syöteasetukset, viimeisimmät ajovirheet ja
                tarkistettavat paikat) ja kertoo suomeksi, mitä voit tehdä heti
                Ylläpitokonsolissa ja milloin asia kannattaa eskaloida
                kehittäjälle. Salaisuuksia tai henkilötietoja ei lähetetä.
              </p>

              {/* Valmiit pikakysymykset */}
              <div className="mt-3 flex flex-wrap gap-2">
                {PRESET_QUESTIONS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={askingAssistant}
                    onClick={() => void handleAskAssistant(preset)}
                    className="rounded-xl border border-stone-300 bg-[#F7F6F3] px-3 py-2 text-left text-xs font-medium text-[#2E211B] transition hover:border-[#9E4B16] hover:bg-white disabled:opacity-60"
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void handleAskAssistant()
                }}
                className="mt-4 space-y-3"
              >
                <label className="block text-xs font-semibold text-stone-700">
                  Kuvaile ongelma tai kysymys omin sanoin
                  <textarea
                    rows={3}
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Esim. Miksi Espoon seurakunnan kerho ei näy haussa, tai mitä teen jos Lähellä.fi aikakatkeaa?"
                    className="mt-1 w-full rounded-xl border border-stone-300 bg-[#F7F6F3] p-3 text-sm font-normal text-[#2E211B] placeholder:text-stone-500 focus:border-[#9E4B16] focus:bg-white"
                  />
                </label>

                {diagnoseError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900"
                  >
                    {diagnoseError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={askingAssistant}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#9E4B16] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#823c10] disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  {askingAssistant
                    ? 'Analysoidaan tilannekuvaa…'
                    : 'Kysy Gemini-tukiapurilta'}
                </button>
              </form>

              {diagnoseResult && (
                <div className="mt-5 rounded-2xl border border-stone-300 bg-[#F7F6F3] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          diagnoseResult.method === 'genai'
                            ? 'border-purple-300 bg-purple-100 text-purple-900'
                            : 'border-amber-300 bg-amber-100 text-amber-900'
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {diagnoseResult.method === 'genai'
                          ? `Gemini API (${diagnoseResult.model})`
                          : 'Sääntöpohjainen varatila'}
                      </span>
                      <span className="text-xs text-stone-500">
                        {formatDateTimeFi(diagnoseResult.generatedAt)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        void copyText(diagnoseResult.answer, setCopiedAnswer)
                      }
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-[#2E211B] hover:bg-stone-100"
                    >
                      {copiedAnswer ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-700" />
                          Kopioitu
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Kopioi ohje
                        </>
                      )}
                    </button>
                  </div>

                  {diagnoseResult.fallbackReason && (
                    <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
                      Huomio: {diagnoseResult.fallbackReason}
                    </p>
                  )}

                  <div className="mt-3">
                    <SimpleMarkdownBlock text={diagnoseResult.answer} />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Sivupalkki: Viimeisimmät virheet & pikachecklist */}
          <aside className="space-y-4">
            <div className="rounded-2xl border border-stone-300 bg-white p-4 shadow-xs">
              <h3 className="text-sm font-bold text-[#2E211B]">
                Viimeisimmät virhelokit
              </h3>
              {(health?.recentErrors.length ?? 0) === 0 ? (
                <p className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                  Ei viimeaikaisia synkronointivirheitä.
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {health?.recentErrors.map((err) => (
                    <li
                      key={err.runId}
                      className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-950"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <SourcePill source={err.source} />
                        <span className="text-[11px] text-rose-700">
                          {formatDateTimeFi(err.fetchedAt)}
                        </span>
                      </div>
                      <p className="mt-1.5 font-mono text-[11px] break-words">
                        {err.error}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-2xl border border-stone-300 bg-[#F7F6F3] p-4 text-xs text-stone-700">
              <h3 className="text-sm font-bold text-[#2E211B]">
                Tukihenkilön pikamuistio
              </h3>
              <ul className="mt-2 space-y-1.5">
                <li>
                  <strong>1. Hidas syöte?</strong> Nosta aikakatkaisua (ms)
                  Syötteet &amp; asetukset -välilehdellä.
                </li>
                <li>
                  <strong>2. Virheellinen tapahtuma?</strong> Lisää estosana tai
                  piilota tapahtuma Paikat &amp; moderointi -välilehdellä.
                </li>
                <li>
                  <strong>3. Karttapiste pielessä?</strong> Korjaa osoite ja
                  koordinaatit käsin — ne pysyvät suojattuna seuraavissa
                  synkronoinneissa.
                </li>
                <li>
                  <strong>4. Seurakuntasivun esto (403)?</strong> Älä ohita
                  estoja — ilmoita kehittäjälle, jos avoin KML- tai WP-JSON-syöte
                  muuttuu.
                </li>
              </ul>
            </div>
          </aside>
        </section>
      )}

      {/* VÄLILEHTI 4: VERTAILU SEURAKUNNAT VS. KARON EVENTPULSE */}
      {activeTab === 'compare' && (
        <section className="mt-5 space-y-4">
          <div className="rounded-2xl border border-stone-300 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#2E211B]">
                  Seurakunnat (Postgres v2) vs. Karon EventPulse (benchmark)
                </h2>
                <p className="mt-1 max-w-3xl text-sm text-stone-600">
                  Vertaa uutta avoimiin seurakuntasyötteisiin perustuvaa{' '}
                  <code className="rounded bg-stone-100 px-1 text-xs">
                    seurakunnat
                  </code>
                  -lähdettä vanhan{' '}
                  <code className="rounded bg-stone-100 px-1 text-xs">
                    /api/events
                  </code>
                  -reitin{' '}
                  <code className="rounded bg-stone-100 px-1 text-xs">
                    karo-eventpulse-feed
                  </code>
                  -vertailuaineistoon (koordinaattiero metreinä).
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void loadComparison()}
                  disabled={loadingCompare}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#2E211B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#46332a] disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loadingCompare ? 'animate-spin' : ''}`}
                  />
                  {loadingCompare ? 'Ladataan…' : 'Päivitä vertailu'}
                </button>

                <button
                  type="button"
                  disabled={!karoComparison}
                  onClick={() =>
                    void copyText(buildCompareReport(), setCopiedCompare)
                  }
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#2E211B] hover:bg-stone-100 disabled:opacity-50"
                >
                  {copiedCompare ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                      Raportti kopioitu
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Kopioi raportti
                    </>
                  )}
                </button>
              </div>
            </div>

            {compareError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900"
              >
                Vertailun lataus epäonnistui: {compareError}
              </div>
            )}

            {loadingCompare && !karoComparison && (
              <p className="mt-4 text-sm text-stone-600">
                Haetaan Seurakunnat-tapahtumia ja Karon EventPulse-syötettä…
              </p>
            )}

            {karoComparison && compareV2 && compareLegacy && (
              <>
                {/* Yhteenvetokortit */}
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3.5">
                    <div className="text-xs font-semibold text-teal-900">
                      Seurakunnat (Postgres v2)
                    </div>
                    <div className="mt-1 text-2xl font-bold text-teal-950">
                      {karoComparison.totalSeurakunnat}
                    </div>
                    <div className="mt-1 text-xs text-teal-900">
                      Hki {karoComparison.seurakunnatByCity.Helsinki ?? 0} · Esp{' '}
                      {karoComparison.seurakunnatByCity.Espoo ?? 0} · Van{' '}
                      {karoComparison.seurakunnatByCity.Vantaa ?? 0} · Kau{' '}
                      {karoComparison.seurakunnatByCity.Kauniainen ?? 0}
                    </div>
                  </div>

                  <div className="rounded-xl border border-stone-200 bg-[#F7F6F3] p-3.5">
                    <div className="text-xs font-semibold text-stone-700">
                      EventPulse (Karo benchmark)
                    </div>
                    <div className="mt-1 text-2xl font-bold text-[#2E211B]">
                      {karoComparison.totalKaro}
                    </div>
                    <div className="mt-1 text-xs text-stone-600">
                      Lähde: vanha <code>/api/events</code> (vain luku)
                    </div>
                  </div>

                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                    <div className="text-xs font-semibold text-emerald-900">
                      1:1-osumat &amp; sarjat
                    </div>
                    <div className="mt-1 text-2xl font-bold text-emerald-950">
                      {karoComparison.exactMatches} / {karoComparison.totalKaro}
                    </div>
                    <div className="mt-1 text-xs text-emerald-900">
                      Sarjaosumat: {karoComparison.seriesMatches} · Yli 7 pv:{' '}
                      {karoComparison.beyond7d}
                    </div>
                  </div>

                  <div className="rounded-xl border border-stone-200 bg-white p-3.5">
                    <div className="text-xs font-semibold text-stone-700">
                      Suurin koordinaattiero
                    </div>
                    <div className="mt-1 text-2xl font-bold text-[#2E211B]">
                      {karoComparison.maxDistanceMeters !== null
                        ? `${karoComparison.maxDistanceMeters} m`
                        : '—'}
                    </div>
                    <div className="mt-1 text-xs text-stone-600">
                      Haversine-etäisyys Karon ja v2-koordinaattien välillä
                    </div>
                  </div>
                </div>

                {/* 1:1 koordinaattitaulukko */}
                <div role="region" aria-label="Vieritettävä taulukko" tabIndex={0} className="mt-5 overflow-x-auto">
                  <table className="w-full min-w-[740px] border-collapse text-left text-xs">
                    <caption className="sr-only">
                      Seurakunnat ja Karon EventPulse 1:1 koordinaattivertailu
                    </caption>
                    <thead>
                      <tr className="border-b border-stone-200 text-[#574941]">
                        <th scope="col" className="py-2 pr-3 font-semibold">
                          Karon EventPulse -tapahtuma
                        </th>
                        <th scope="col" className="py-2 pr-3 font-semibold">Päivä</th>
                        <th scope="col" className="py-2 pr-3 font-semibold">Osumatila</th>
                        <th scope="col" className="py-2 pr-3 font-semibold">
                          Seurakunnat (akocoreproto-antigravity) -paikka
                        </th>
                        <th scope="col" className="py-2 pr-3 font-semibold">
                          Koordinaatit (akocoreproto-antigravity vs. Karo)
                        </th>
                        <th scope="col" className="py-2 text-right font-semibold">
                          Ero (m)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {karoComparison.rows.map((row) => (
                        <tr key={row.karo.id} className="hover:bg-stone-50">
                          <td className="py-2.5 pr-3">
                            <div className="font-semibold text-[#2E211B]">
                              {row.karo.title}
                            </div>
                            <div className="text-[11px] text-stone-500">
                              {row.karo.locationName || row.karo.address || '—'}
                            </div>
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap text-stone-700">
                            {toHelsinkiDateKey(row.karo.startDate) || '—'}
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            {row.matchKind === 'exact-1to1' ? (
                              <span className="rounded-full border border-emerald-300 bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-900">
                                1:1 osuma
                              </span>
                            ) : row.matchKind === 'series-match' ? (
                              <span className="rounded-full border border-sky-300 bg-sky-100 px-2 py-0.5 font-semibold text-sky-900">
                                Sarjaosuma (7 pv)
                              </span>
                            ) : row.matchKind === 'beyond-7d-window' ? (
                              <span className="rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
                                Yli 7 pv ikkuna
                              </span>
                            ) : (
                              <span className="rounded-full border border-rose-300 bg-rose-100 px-2 py-0.5 font-semibold text-rose-900">
                                Ei osumaa
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 text-stone-700">
                            {row.matched ? (
                              <div>
                                <div className="font-medium">
                                  {row.matched.venue.name}
                                </div>
                                <div className="text-[11px] text-stone-500">
                                  {row.matched.venue.municipality ?? '—'} ·{' '}
                                  {row.matched.venue.geoConfidence}
                                </div>
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-[11px] text-stone-600">
                            <div>
                              v2:{' '}
                              {row.v2Coords
                                ? `${row.v2Coords.lat.toFixed(4)}, ${row.v2Coords.lon.toFixed(4)}`
                                : '—'}
                            </div>
                            <div>
                              Karo:{' '}
                              {row.karoCoords
                                ? `${row.karoCoords.lat.toFixed(4)}, ${row.karoCoords.lon.toFixed(4)}`
                                : '—'}
                            </div>
                          </td>
                          <td className="py-2.5 text-right font-mono font-semibold whitespace-nowrap">
                            {row.distanceMeters !== null ? (
                              <span
                                className={
                                  row.distanceMeters <= 200
                                    ? 'text-emerald-800'
                                    : row.distanceMeters <= 1000
                                      ? 'text-amber-800'
                                      : 'text-rose-800'
                                }
                              >
                                {row.distanceMeters} m
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      ))}
                      {karoComparison.rows.length === 0 && (
                        <tr>
                          <td
                            colSpan={6}
                            className="py-4 text-center text-stone-500"
                          >
                            Vanhassa /api/events-syötteessä ei ollut
                            karo-eventpulse-feed-tapahtumia.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Yleiskuva kaikista lähteistä */}
                <div className="mt-5 rounded-xl border border-stone-200 bg-[#F7F6F3] p-4">
                  <h3 className="text-sm font-bold text-[#2E211B]">
                    Kaikkien lähteiden vertailu (Postgres v2 vs. vanha /api/events)
                  </h3>
                  <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-lg bg-white p-2.5">
                      <span className="text-stone-500">Yhteensä:</span>{' '}
                      <strong>{compareV2.total}</strong> vs.{' '}
                      {compareLegacy.total ?? compareLegacy.events?.length ?? 0}
                    </div>
                    <div className="rounded-lg bg-white p-2.5">
                      <span className="text-stone-500">Linked Events:</span>{' '}
                      <strong>{compareV2.countsBySource['linked-events']}</strong>{' '}
                      vs. {compareLegacy.sources?.linkedEventsCount ?? 0}
                    </div>
                    <div className="rounded-lg bg-white p-2.5">
                      <span className="text-stone-500">Lähellä.fi:</span>{' '}
                      <strong>{compareV2.countsBySource.lahella}</strong> vs.{' '}
                      {compareLegacy.sources?.lahellaCount ?? 0}
                    </div>
                    <div className="rounded-lg bg-white p-2.5">
                      <span className="text-stone-500">
                        Seurakunnat / EventPulse:
                      </span>{' '}
                      <strong>{compareV2.countsBySource.seurakunnat ?? 0}</strong>{' '}
                      vs. {compareLegacy.sources?.karoCount ?? 0}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </section>
      )}
    </main>
  )
}
