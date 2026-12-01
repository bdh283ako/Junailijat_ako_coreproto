'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CalendarSearch,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  FileJson,
  GitCompare,
  HeartHandshake,
  Mail,
  MapPin,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Wrench,
  XCircle,
} from 'lucide-react'
import { PKS_CITIES } from '@shellproto/pksAreas'
import type {
  ClassificationMethod,
  ContentCategory,
  FeedSourceId,
  GeoConfidence,
} from '@/lib/akocoreproto-antigravity'
import TukiEventsAndComparePanel from './TukiEventsAndComparePanel'
import TukiDuplicatesPanel from './TukiDuplicatesPanel'
import TukiGeocodePanel from './TukiGeocodePanel'
import TukiProfilesPanel from './TukiProfilesPanel'
import TukiSupportGroupCard, {
  type SupportActorSummary,
  type SupportUserItem,
} from './TukiSupportGroupCard'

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
  url?: string | null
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
  currentActor?: SupportActorSummary
  envAllowlist?: {
    emailCount: number
    domains: string[]
  }
  supportUsers?: SupportUserItem[]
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

type UnifiedTab =
  | 'feeds'
  | 'events'
  | 'compare'
  | 'seurakunnat-vs-karo'
  | 'duplicates'
  | 'profiles'
  | 'moderation'
  | 'troubleshoot'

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
  'Miten tulkitsen Seurakunnat vs. EventPulse -vertailun erot oikein?',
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
            className="rounded bg-[#F0EEE9] px-1 py-0.5 font-mono text-xs text-[#2E211B]"
          >
            {part.slice(1, -1)}
          </code>
        )
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>
    })
  }

  return (
    <div className="space-y-2 text-sm leading-relaxed text-[#2E211B]">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim()
        if (!line) return <div key={idx} className="h-1" />
        if (line.startsWith('### ') || line.startsWith('## ')) {
          return (
            <h3
              key={idx}
              className="pt-2 text-base font-bold text-[#2E211B]"
            >
              {renderInline(line.replace(/^#{2,3}\s+/, ''))}
            </h3>
          )
        }
        if (line.startsWith('#### ')) {
          return (
            <h4 key={idx} className="pt-1.5 text-sm font-bold text-[#9E4B16]">
              {renderInline(line.slice(5))}
            </h4>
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

export interface UnifiedSupportConsoleProps {
  initialActor?: SupportActorSummary
}

export default function UnifiedSupportConsole({
  initialActor,
}: UnifiedSupportConsoleProps = {}) {
  const [activeTab, setActiveTab] = useState<UnifiedTab>('feeds')
  const [refreshToken, setRefreshToken] = useState(0)

  // Overview state
  const [overview, setOverview] = useState<OverviewApiResponse | null>(null)
  const [loadingOverview, setLoadingOverview] = useState(true)
  const [overviewError, setOverviewError] = useState<string | null>(null)

  // Global status banner
  const [banner, setBanner] = useState<{
    kind: 'success' | 'error'
    text: string
  } | null>(null)

  // Feed configs
  const [drafts, setDrafts] = useState<Record<string, ConfigDraft>>({})
  const [savingSource, setSavingSource] = useState<FeedSourceId | null>(null)
  const [syncingSource, setSyncingSource] = useState<string | null>(null)
  const [seedingDemoFamilies, setSeedingDemoFamilies] = useState<'seed' | 'clean' | null>(null)
  const [sendingTestEmail, setSendingTestEmail] = useState(false)

  // Venues moderation
  const [venueFilter, setVenueFilter] = useState<
    'needs-review' | 'outside-pks' | 'verified' | 'all'
  >('needs-review')
  const [venues, setVenues] = useState<AdminVenueRecord[]>([])
  const [loadingVenues, setLoadingVenues] = useState(false)
  const [editingVenueId, setEditingVenueId] = useState<number | null>(null)
  const [venueDraft, setVenueDraft] = useState<VenueDraft | null>(null)
  const [savingVenueId, setSavingVenueId] = useState<number | null>(null)
  const [venueEditError, setVenueEditError] = useState<string | null>(null)

  // Events moderation
  const [eventQueryInput, setEventQueryInput] = useState('')
  const [eventQueryApplied, setEventQueryApplied] = useState('')
  const [showInactiveEvents, setShowInactiveEvents] = useState(true)
  const [moderationEvents, setModerationEvents] = useState<
    AdminEventModerationRecord[]
  >([])
  const [loadingModerationEvents, setLoadingModerationEvents] = useState(false)
  const [moderatingEventId, setModeratingEventId] = useState<string | null>(null)

  // Gemini troubleshooting
  const [question, setQuestion] = useState('')
  const [askingAssistant, setAskingAssistant] = useState(false)
  const [diagnoseError, setDiagnoseError] = useState<string | null>(null)
  const [diagnoseResult, setDiagnoseResult] =
    useState<DiagnoseApiResponse | null>(null)
  const [copiedAnswer, setCopiedAnswer] = useState(false)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const handleSeedDemoFamilies = async () => {
    setSeedingDemoFamilies('seed')
    setBanner(null)
    try {
      const res = await fetch('/api/akocoreproto-antigravity/tuki/seed-demo-families', {
        method: 'POST',
      })
      const data = (await res.json()) as {
        cleanedCount?: number
        seededCount?: number
        divorcedCount?: number
        girlsCount?: number
        boysCount?: number
        error?: string
      }
      if (!res.ok) {
        throw new Error(data.error || `Demoperheiden alustus epäonnistui (HTTP ${res.status}).`)
      }
      setBanner({
        kind: 'success',
        text: `Demoperheet alustettu: siivottiin ${data.cleanedCount ?? 0} vanhaa ja luotiin ${data.seededCount ?? 21} demoperhettä (eronneita ${data.divorcedCount ?? 6}, tyttöjä ${data.girlsCount ?? 0}, poikia ${data.boysCount ?? 0}).`,
      })
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Demoperheiden alustus epäonnistui.',
      })
    } finally {
      setSeedingDemoFamilies(null)
    }
  }

  const handleCleanDemoFamilies = async () => {
    setSeedingDemoFamilies('clean')
    setBanner(null)
    try {
      const res = await fetch('/api/akocoreproto-antigravity/tuki/seed-demo-families', {
        method: 'DELETE',
      })
      const data = (await res.json()) as { cleanedCount?: number; error?: string }
      if (!res.ok) {
        throw new Error(data.error || `Demoperheiden poisto epäonnistui (HTTP ${res.status}).`)
      }
      setBanner({
        kind: 'success',
        text: `Poistettiin ${data.cleanedCount ?? 0} demoperhettä tietokannasta (oikeat käyttäjätilit säilyivät koskemattomina).`,
      })
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Demoperheiden poisto epäonnistui.',
      })
    } finally {
      setSeedingDemoFamilies(null)
    }
  }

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
          : 'Tukikonsolin tilannekuvan lataus epäonnistui.',
      )
    } finally {
      setLoadingOverview(false)
    }
  }, [])

  useEffect(() => {
    void loadOverview()
  }, [loadOverview])

  const loadVenues = useCallback(
    async (filter: 'needs-review' | 'outside-pks' | 'verified' | 'all') => {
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
        text: `Lähteen "${source}" asetukset tallennettu. Aja synkronointi, jotta uudet asetukset tulevat heti voimaan.`,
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
      setRefreshToken((n) => n + 1)
      await loadOverview()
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

  const handleSendTestEmail = async () => {
    setSendingTestEmail(true)
    setBanner(null)
    try {
      const res = await fetch('/api/akocoreproto-antigravity/tuki/test-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
        cache: 'no-store',
      })
      const json = (await res.json()) as {
        ok?: boolean
        toEmail?: string
        mode?: 'resend' | 'log-only'
        from?: string
        messageId?: string | null
        remaining24h?: number
        limit24h?: number
        error?: string
      }
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`)
      }
      const modeLabel =
        json.mode === 'resend'
          ? `lähetetty Resendillä (${json.from ?? 'resend.anakana.fi'}${json.messageId ? `, ID: ${json.messageId}` : ''})`
          : `tallennettu lokitilaan (RESEND_API_KEY ei vielä asetettu, lähettäjä: ${json.from ?? 'resend.anakana.fi'})`
      setBanner({
        kind: 'success',
        text: `Testisähköposti osoitteeseen ${json.toEmail ?? currentActor?.email ?? 'tuki'} ${modeLabel}. Kiintiö jäljellä: ${json.remaining24h ?? '?'}/${json.limit24h ?? 10} (24 h).`,
      })
    } catch (err) {
      setBanner({
        kind: 'error',
        text:
          err instanceof Error
            ? `Testisähköpostin lähetys epäonnistui: ${err.message}`
            : 'Testisähköpostin lähetys epäonnistui.',
      })
    } finally {
      setSendingTestEmail(false)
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
      setRefreshToken((n) => n + 1)
      await Promise.all([loadVenues(venueFilter), loadOverview()])
    } catch (err) {
      setVenueEditError(
        err instanceof Error ? err.message : 'Paikan tallennus epäonnistui.',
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
            ? 'Tukihenkilö piilotti tapahtuman tukikonsolissa'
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
      setRefreshToken((n) => n + 1)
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

  const copyAnswer = async (text: string) => {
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
      setCopiedAnswer(true)
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedAnswer(false)
        copyTimerRef.current = null
      }, 2000)
    }
  }

  const health = overview?.health
  const currentActor = overview?.currentActor ?? initialActor
  const venuesToReviewCount = health
    ? health.venueGeoCounts.municipalityFallback +
      health.venueGeoCounts.unverified
    : 0

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto min-h-screen w-full px-3 py-5 text-[#2E211B] sm:px-5 min-[1200px]:w-[80%] min-[1200px]:max-w-[1720px] min-[1200px]:px-0"
    >
      {/* Onepager-yläpalkki: 3 selkeää riviä, otsikko ei koskaan kapene */}
      <header className="rounded-2xl border border-[#7E7A70]/70 bg-[#F0EEE9] p-4 sm:p-5 shadow-xs space-y-3.5">
        {/* Rivi 1: tilatiedot vasemmalla, syöte- ja paluulinkit oikealla */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#9E4B16] px-3 py-0.5 text-xs font-semibold text-white">
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
              Junailijat · Tuki &amp; Ylläpito
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#2F5D50]/40 bg-[#E7F1EF] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#1A3C34]">
              ag-d3.10-nightly
              {process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA
                ? ` · ${process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA.slice(0, 7)}`
                : ''}
              {process.env.NEXT_PUBLIC_VERCEL_ENV
                ? ` (${process.env.NEXT_PUBLIC_VERCEL_ENV})`
                : ''}
            </span>
            {currentActor && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#7E7A70]/60 bg-white px-2.5 py-0.5 text-xs font-medium text-[#2E211B]">
                {currentActor.email} · <strong>{currentActor.role}</strong>
              </span>
            )}
            {health?.generatedAt && (
              <span className="text-xs text-[#574941]">
                Tilannekuva: {formatDateTimeFi(health.generatedAt)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <a
              href="/api/akocoreproto-antigravity/events"
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[#7E7A70]/60 bg-white px-2.5 py-1 text-xs font-medium text-[#2E211B] transition hover:bg-[#F7F6F3]"
            >
              <FileJson className="h-3.5 w-3.5 text-[#574941]" strokeWidth={2} />
              JSON
              <ExternalLink className="h-3 w-3 text-[#574941]" strokeWidth={2} />
            </a>
            <a
              href="/api/akocoreproto-antigravity/events/feed.jsonld"
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[#7E7A70]/60 bg-white px-2.5 py-1 text-xs font-medium text-[#2E211B] transition hover:bg-[#F7F6F3]"
            >
              <Code2 className="h-3.5 w-3.5 text-[#574941]" strokeWidth={2} />
              JSON-LD
              <ExternalLink className="h-3 w-3 text-[#574941]" strokeWidth={2} />
            </a>
            <Link
              href="/"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[#7E7A70]/60 bg-white px-3 py-1 text-xs font-semibold text-[#2E211B] transition hover:bg-[#F7F6F3]"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-[#574941]" strokeWidth={2} />
              Etusivu
            </Link>
          </div>
        </div>

        {currentActor?.via === 'local-dev-bypass' && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-950">
            Paikallinen kehitystila (<code>localhost</code>): kirjautuminen on ohitettu, koska{' '}
            <code>TUKI_ALLOWED_EMAILS</code> ei ole asetettu. Tuotannossa ja Vercel Preview&apos;ssä
            pääsy on aina rajattu tukiryhmälle (fail-closed).
          </div>
        )}

        {/* Rivi 2: täysileveä otsikko ja tiivis kuvaus */}
        <div className="w-full">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#2E211B] sm:text-3xl">
            Tapahtumat &amp; Kohtaamispaikat — Tukikonsoli
          </h1>
          <p className="mt-1 text-sm text-[#574941]">
            Hallitse syötteitä, tutki tapahtumia ja geo-laatua, tarkastele duplikaattilokia,
            vertaa aineistoja ja käytä Gemini-tukiapuria yhdestä näkymästä.
          </p>
        </div>

        {/* Rivi 3: toimintopalkki omalla rivillään (syötteet + demoaineisto eroteltuna) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#7E7A70]/25 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSync()}
              disabled={syncingSource !== null}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#9E4B16] px-4 py-2 text-xs sm:text-sm font-semibold text-white transition hover:bg-[#823c10] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${syncingSource === 'all' ? 'animate-spin' : ''}`}
                strokeWidth={2}
              />
              {syncingSource === 'all' ? 'Synkronoidaan…' : 'Synkronoi kaikki'}
            </button>

            <button
              type="button"
              onClick={() => {
                setRefreshToken((n) => n + 1)
                void loadOverview()
              }}
              disabled={loadingOverview}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#7E7A70]/70 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-[#2E211B] transition hover:bg-[#F7F6F3] disabled:opacity-60"
            >
              <Database className="h-4 w-4 text-[#574941]" strokeWidth={2} />
              Päivitä näkymä
            </button>

            <button
              type="button"
              onClick={() => void handleSendTestEmail()}
              disabled={sendingTestEmail}
              title="Lähettää testisähköpostin kirjautuneen tukihenkilön osoitteeseen (resend.anakana.fi)"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#7E7A70]/70 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-[#2E211B] transition hover:bg-[#F7F6F3] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Mail className="h-4 w-4 text-[#574941]" strokeWidth={2} />
              {sendingTestEmail ? 'Lähetetään testiä…' : 'Testisähköposti'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSeedDemoFamilies()}
              disabled={seedingDemoFamilies !== null}
              title="Siivoaa vanhat demo-seed-perheet ja alustaa 21 demoperhettä tietokantaan"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#2F5D50] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Users className="h-4 w-4" strokeWidth={2} />
              {seedingDemoFamilies === 'seed'
                ? 'Alustetaan demoperheitä…'
                : 'Alusta 21 demoperhettä'}
            </button>

            <button
              type="button"
              onClick={() => void handleCleanDemoFamilies()}
              disabled={seedingDemoFamilies !== null}
              title="Poistaa demo-seed-demoperheet tietokannasta"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#7E7A70]/70 bg-white px-3 py-2 text-xs sm:text-sm font-medium text-[#2E211B] transition hover:bg-rose-50 hover:text-rose-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Trash2 className="h-4 w-4 text-[#574941]" strokeWidth={2} />
              {seedingDemoFamilies === 'clean' ? 'Poistetaan…' : 'Poista demot'}
            </button>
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
              <div className="rounded-xl border border-[#7E7A70]/50 bg-white p-3.5">
                <div className="text-xs font-semibold tracking-wide text-[#574941] uppercase">
                  Aktiiviset tapahtumat
                </div>
                <div className="mt-1 text-2xl font-bold text-[#2E211B]">
                  {health.activeEventsTotal}
                </div>
                <div className="mt-1 text-xs text-[#574941]">
                  LE {health.countsBySource['linked-events']} · Lähellä{' '}
                  {health.countsBySource.lahella} · Seurakunnat{' '}
                  {health.countsBySource.seurakunnat}
                </div>
              </div>

              <div className="rounded-xl border border-[#7E7A70]/50 bg-white p-3.5">
                <div className="text-xs font-semibold tracking-wide text-[#574941] uppercase">
                  Paikkojen geo-laatu
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-[#2F5D50]">
                    {health.venueGeoCounts.exact}
                  </span>
                  <span className="text-xs text-[#574941]">tarkkaa</span>
                </div>
                <div className="mt-1 text-xs text-[#574941]">
                  Fallback {health.venueGeoCounts.municipalityFallback} ·
                  Vahvistamaton {health.venueGeoCounts.unverified} · Käsin{' '}
                  {health.venueGeoCounts.verifiedManually}
                </div>
              </div>

              <div className="rounded-xl border border-[#7E7A70]/50 bg-white p-3.5">
                <div className="text-xs font-semibold tracking-wide text-[#574941] uppercase">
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
                <div className="mt-1 text-xs text-[#574941]">
                  Piilotetut / päättyneet: {health.hiddenOrExpiredEventsTotal}
                </div>
              </div>

              <div className="rounded-xl border border-[#7E7A70]/50 bg-white p-3.5">
                <div className="text-xs font-semibold tracking-wide text-[#574941] uppercase">
                  Gemini-tuki &amp; luokittelu
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold">
                  {health.geminiApiKeyConfigured ? (
                    <>
                      <CheckCircle2
                        className="h-4 w-4 text-[#2F5D50]"
                        strokeWidth={2}
                      />
                      <span className="text-[#2F5D50]">API-avain käytössä</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle
                        className="h-4 w-4 text-[#9E4B16]"
                        strokeWidth={2}
                      />
                      <span className="text-[#9E4B16]">
                        Varatila (ei avainta)
                      </span>
                    </>
                  )}
                </div>
                <div className="mt-1 text-xs text-[#574941]">
                  Oletusmalli:{' '}
                  <code className="rounded bg-[#F0EEE9] px-1">
                    {health.geminiClassifierModel}
                  </code>
                </div>
              </div>
            </div>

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
                      <XCircle
                        className="mt-0.5 h-4 w-4 shrink-0 text-rose-700"
                        strokeWidth={2}
                      />
                    ) : alert.severity === 'warning' ? (
                      <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                        strokeWidth={2}
                      />
                    ) : (
                      <CheckCircle2
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                        strokeWidth={2}
                      />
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

      {/* Sticky onepager-välilehtipalkki */}
      <div
        role="tablist"
        aria-label="Tukikonsolin välilehdet"
        className="sticky top-2 z-20 mt-4 flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#7E7A70]/45 bg-[#F7F6F3]/95 p-2 shadow-xs backdrop-blur-xs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'feeds'}
          onClick={() => setActiveTab('feeds')}
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition ${
            activeTab === 'feeds'
              ? 'border-[#2E211B] bg-[#2E211B] text-white'
              : 'border-[#7E7A70] bg-white text-[#2E211B] hover:bg-[#F0EEE9]'
          }`}
        >
          <Settings2 aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
          Syötteet &amp; asetukset
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'events'}
          onClick={() => setActiveTab('events')}
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition ${
            activeTab === 'events'
              ? 'border-[#2E211B] bg-[#2E211B] text-white'
              : 'border-[#7E7A70] bg-white text-[#2E211B] hover:bg-[#F0EEE9]'
          }`}
        >
          <CalendarSearch aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
          Tapahtumat &amp; Geo-laatu
          {health && (
            <span className="rounded-full bg-[#9CB9B7] px-2 py-0.5 text-xs font-bold text-[#2E211B]">
              {health.activeEventsTotal}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'compare'}
          onClick={() => setActiveTab('compare')}
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition ${
            activeTab === 'compare'
              ? 'border-[#2E211B] bg-[#2E211B] text-white'
              : 'border-[#7E7A70] bg-white text-[#2E211B] hover:bg-[#F0EEE9]'
          }`}
        >
          <GitCompare aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
          Rinnakkaisvertailu
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'seurakunnat-vs-karo'}
          onClick={() => setActiveTab('seurakunnat-vs-karo')}
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition ${
            activeTab === 'seurakunnat-vs-karo'
              ? 'border-[#2E211B] bg-[#2E211B] text-white'
              : 'border-teal-700/60 bg-teal-50/70 text-teal-950 hover:bg-teal-100/70'
          }`}
        >
          <GitCompare aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
          Seurakunnat vs. EventPulse
          {health && (
            <span className="rounded-full bg-teal-800 px-2 py-0.5 text-xs font-bold text-white">
              {health.countsBySource.seurakunnat ?? 0}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'duplicates'}
          onClick={() => setActiveTab('duplicates')}
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition ${
            activeTab === 'duplicates'
              ? 'border-[#2E211B] bg-[#2E211B] text-white'
              : 'border-[#7E7A70] bg-white text-[#2E211B] hover:bg-[#F0EEE9]'
          }`}
        >
          <Copy aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
          Duplikaatit
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'profiles'}
          onClick={() => setActiveTab('profiles')}
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition ${
            activeTab === 'profiles'
              ? 'border-[#2E211B] bg-[#2E211B] text-white'
              : 'border-[#7E7A70] bg-white text-[#2E211B] hover:bg-[#F0EEE9]'
          }`}
        >
          <Users aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
          Käyttäjät
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'moderation'}
          onClick={() => setActiveTab('moderation')}
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition ${
            activeTab === 'moderation'
              ? 'border-[#2E211B] bg-[#2E211B] text-white'
              : 'border-[#7E7A70] bg-white text-[#2E211B] hover:bg-[#F0EEE9]'
          }`}
        >
          <MapPin aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
          Paikat &amp; moderointi
          {venuesToReviewCount > 0 && (
            <span className="rounded-full bg-[#BE5518] px-2 py-0.5 text-xs font-bold text-white">
              {venuesToReviewCount}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'troubleshoot'}
          onClick={() => setActiveTab('troubleshoot')}
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition ${
            activeTab === 'troubleshoot'
              ? 'border-[#2E211B] bg-[#2E211B] text-white'
              : 'border-[#7E7A70] bg-white text-[#2E211B] hover:bg-[#F0EEE9]'
          }`}
        >
          <Wrench aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
          Vianselvitys &amp; Gemini-tuki
        </button>
      </div>

      {/* VÄLILEHTI 1: SYÖTTEET & ASETUKSET */}
      {activeTab === 'feeds' && (
        <section className="mt-5 space-y-6">
          <div className="rounded-2xl border border-[#7E7A70]/50 bg-white p-5 shadow-xs">
            <h2 className="font-display text-lg font-bold text-[#2E211B]">
              Tietolähteiden parametrit ja suodatuslogiikka
            </h2>
            <p className="mt-1 text-sm text-[#574941]">
              Muutokset tallennetaan tietokannan{' '}
              <code className="rounded bg-[#F0EEE9] px-1 text-xs">
                ag_feed_configs
              </code>
              -tauluun ja tulevat voimaan heti seuraavassa synkronoinnissa.
              Paikkatieto- ja osoitevalidointi pysyy aina sääntöpohjaisena
              (tekoäly ei arvaa koordinaatteja).
            </p>

            {loadingOverview && !overview ? (
              <p className="mt-4 text-sm text-[#574941]">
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
                      className="rounded-xl border border-[#7E7A70]/60 bg-[#F7F6F3] p-4"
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
                          <p className="mt-1 text-xs text-[#574941]">
                            {meta.description}
                          </p>
                        </div>
                        <div className="text-xs text-[#574941]">
                          Päivitetty: {formatDateTimeFi(cfg.updatedAt)}
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap gap-4">
                        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-[#2E211B]">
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
                            className="h-4 w-4 rounded border-[#7E7A70] accent-[#9E4B16]"
                          />
                          Syöte käytössä (mukana yhteissynkronoinnissa)
                        </label>

                        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-[#2E211B]">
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
                            className="h-4 w-4 rounded border-[#7E7A70] accent-[#9E4B16]"
                          />
                          Gemini-luokittelu harmaan alueen tapahtumille
                        </label>

                        {cfg.source === 'linked-events' && (
                          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-[#2E211B]">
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
                              className="h-4 w-4 rounded border-[#7E7A70] accent-[#9E4B16]"
                            />
                            Yleinen täydennyshaku (jos avainsanahaku tuottaa vähän)
                          </label>
                        )}

                        {cfg.source === 'lahella' && (
                          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-[#2E211B]">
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
                              className="h-4 w-4 rounded border-[#7E7A70] accent-[#9E4B16]"
                            />
                            Vain fyysiset kohtaamispaikat (ei pelkkiä etäpalveluja)
                          </label>
                        )}
                      </div>

                      <div className="mt-3 grid gap-3 sm:grid-cols-3">
                        <label className="block text-xs font-semibold text-[#574941]">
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
                            className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] bg-white px-3 py-2 text-sm font-normal text-[#2E211B]"
                          />
                        </label>

                        <label className="block text-xs font-semibold text-[#574941]">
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
                            className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] bg-white px-3 py-2 text-sm font-normal text-[#2E211B]"
                          />
                        </label>

                        <label className="block text-xs font-semibold text-[#574941]">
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
                            className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] bg-white px-3 py-2 text-sm font-normal text-[#2E211B]"
                          />
                        </label>
                      </div>

                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <label className="block text-xs font-semibold text-[#574941]">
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
                            className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] bg-white px-3 py-2 text-sm font-normal text-[#2E211B] placeholder:text-stone-400"
                          />
                        </label>

                        <label className="block text-xs font-semibold text-[#574941]">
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
                            className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] bg-white px-3 py-2 text-sm font-normal text-[#2E211B] placeholder:text-stone-400"
                          />
                        </label>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSaveConfig(cfg.source)}
                          disabled={isSaving}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#2E211B] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#46332a] disabled:opacity-60"
                        >
                          <Save className="h-4 w-4" strokeWidth={2} />
                          {isSaving ? 'Tallennetaan…' : 'Tallenna asetukset'}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleSync(cfg.source)}
                          disabled={syncingSource !== null}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#9E4B16] bg-white px-4 py-2 text-xs font-semibold text-[#9E4B16] transition hover:bg-[#9E4B16]/10 disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`}
                            strokeWidth={2}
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

          <div className="rounded-2xl border border-[#7E7A70]/50 bg-white p-5 shadow-xs">
            <h2 className="font-display text-lg font-bold text-[#2E211B]">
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
                    <tr key={run.runId} className="hover:bg-[#F7F6F3]">
                      <td className="py-2 pr-3 whitespace-nowrap text-[#2E211B]">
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
                      <td className="py-2 pr-3 text-right font-mono text-[#574941]">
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
                        className="py-4 text-center text-[#574941]"
                      >
                        Ei vielä tallennettuja synkronointiajoja.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {currentActor && (
            <TukiSupportGroupCard
              currentActor={currentActor}
              users={overview?.supportUsers ?? []}
              envAllowlist={overview?.envAllowlist}
              onChanged={loadOverview}
            />
          )}
        </section>
      )}

      {/* VÄLILEHTI 2, 3 & 4: TAPAHTUMAT & GEO-LAATU + RINNAKKAISVERTAILU + SEURAKUNNAT VS. EVENTPULSE */}
      {(activeTab === 'events' ||
        activeTab === 'compare' ||
        activeTab === 'seurakunnat-vs-karo') && (
        <TukiEventsAndComparePanel
          mode={activeTab}
          refreshToken={refreshToken}
        />
      )}

      {/* VÄLILEHTI 4: PAIKAT & MODEROINTI */}
      {activeTab === 'moderation' && (
        <section className="mt-5 space-y-6">
          {/* Digitransit-geokoodaus ja lokin vienti */}
          <TukiGeocodePanel
            refreshToken={refreshToken}
            onGeocoded={() => {
              setRefreshToken((n) => n + 1)
              void Promise.all([loadVenues(venueFilter), loadOverview()])
            }}
          />

          {/* Osa A: Paikkojen varmennus */}
          <div className="rounded-2xl border border-[#7E7A70]/50 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#2E211B]">
                  Paikkojen sijaintitarkistus ja käsin varmentaminen
                </h2>
                <p className="mt-1 text-sm text-[#574941]">
                  Kun syöte ei anna tarkkoja koordinaatteja tai ne osuvat väärän
                  kunnan alueelle, korjaa virallinen osoite ja koordinaatit
                  täällä. Järjestelmä tarkistaa aina, että koordinaatit ovat
                  pääkaupunkiseudun ja valitun kunnan rajojen sisällä.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['needs-review', 'Tarkistettavat'],
                    ['outside-pks', 'PKS:n ulkopuolella'],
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
                    className={`min-h-11 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                      venueFilter === value
                        ? 'border-[#9E4B16] bg-[#9E4B16] text-white'
                        : 'border-[#7E7A70] bg-white text-[#2E211B] hover:bg-[#F0EEE9]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {loadingVenues ? (
              <p className="mt-4 text-sm text-[#574941]">Ladataan paikkoja…</p>
            ) : venues.length === 0 ? (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                Ei paikkoja tässä suodattimessa. Kaikki näkyvät paikat ovat
                kunnossa!
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {venues.map((venue) => {
                  const isEditing = editingVenueId === venue.id && venueDraft
                  const isOutsidePksPostal =
                    venue.geoConfidence === 'unverified' &&
                    Boolean(venue.postalCode) &&
                    /^\d{5}$/.test(venue.postalCode!.trim()) &&
                    !/^(00|01|02)/.test(venue.postalCode!.trim())
                  return (
                    <div
                      key={venue.id}
                      className="rounded-xl border border-[#7E7A70]/50 bg-[#F7F6F3] p-4"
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
                                <ShieldCheck className="h-3 w-3" strokeWidth={2} />
                                Käsin varmennettu
                              </span>
                            )}
                            <span className="text-xs text-[#574941]">
                              {venue.activeEventCount} aktiivista tapahtumaa
                            </span>
                          </div>
                          <div className="mt-1 text-xs text-[#2E211B]">
                            {[
                              venue.streetAddress,
                              venue.postalCode,
                              venue.municipality,
                              venue.district,
                            ]
                              .filter(Boolean)
                              .join(', ') || 'Osoitetieto puuttuu'}
                          </div>
                          <div className="mt-1 font-mono text-xs text-[#574941]">
                            Koordinaatit:{' '}
                            {venue.lat !== null && venue.lon !== null
                              ? `${venue.lat.toFixed(5)}, ${venue.lon.toFixed(5)}`
                              : 'ei koordinaatteja'}
                          </div>
                        </div>

                        {!isEditing &&
                          (isOutsidePksPostal ? (
                            <span className="inline-flex min-h-9 items-center rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">
                              PKS:n ulkopuolella · ohitettu automaattisesti
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => startVenueEdit(venue)}
                              className="min-h-11 rounded-xl border border-[#7E7A70] bg-white px-4 py-2 text-xs font-semibold text-[#2E211B] transition hover:bg-[#F0EEE9]"
                            >
                              Muokkaa / varmenna
                            </button>
                          ))}
                      </div>

                      {isEditing && venueDraft && (
                        <div className="mt-3 rounded-xl border border-[#7E7A70] bg-white p-4">
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <label className="block text-xs font-semibold text-[#574941]">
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
                                className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] px-3 py-2 text-sm font-normal"
                              />
                            </label>

                            <label className="block text-xs font-semibold text-[#574941]">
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
                                className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] px-3 py-2 text-sm font-normal"
                              />
                            </label>

                            <label className="block text-xs font-semibold text-[#574941]">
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
                                className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] px-3 py-2 text-sm font-normal"
                              />
                            </label>

                            <label className="block text-xs font-semibold text-[#574941]">
                              Kunta (PKS)
                              <select
                                value={venueDraft.municipality}
                                onChange={(e) =>
                                  setVenueDraft({
                                    ...venueDraft,
                                    municipality: e.target.value,
                                  })
                                }
                                className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] bg-white px-3 py-2 text-sm font-normal"
                              >
                                {PKS_CITIES.map((city) => (
                                  <option key={city} value={city}>
                                    {city}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <label className="block text-xs font-semibold text-[#574941]">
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
                                className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] px-3 py-2 font-mono text-sm font-normal"
                              />
                            </label>

                            <label className="block text-xs font-semibold text-[#574941]">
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
                                className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] px-3 py-2 font-mono text-sm font-normal"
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
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#9E4B16] px-4 py-2 text-xs font-semibold text-white hover:bg-[#823c10] disabled:opacity-60"
                            >
                              <ShieldCheck className="h-4 w-4" strokeWidth={2} />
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
                              className="min-h-11 rounded-xl border border-[#7E7A70] bg-white px-4 py-2 text-xs font-semibold text-[#2E211B] hover:bg-[#F0EEE9]"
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
          <div className="rounded-2xl border border-[#7E7A70]/50 bg-white p-5 shadow-xs">
            <h2 className="font-display text-lg font-bold text-[#2E211B]">
              Tapahtumien moderointi (kategoria &amp; näkyvyys)
            </h2>
            <p className="mt-1 text-sm text-[#574941]">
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
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#574941]"
                  strokeWidth={2}
                />
                <input
                  type="search"
                  value={eventQueryInput}
                  onChange={(e) => setEventQueryInput(e.target.value)}
                  placeholder="Hae tapahtumaa otsikolla, paikalla tai lähteellä…"
                  aria-label="Hae moderoitavia tapahtumia"
                  className="min-h-11 w-full rounded-xl border border-[#7E7A70] bg-[#F7F6F3] py-2 pr-3 pl-9 text-sm focus:border-[#9E4B16] focus:bg-white"
                />
              </div>

              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-[#7E7A70] bg-white px-3 text-xs font-medium text-[#2E211B]">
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
                <Search className="h-4 w-4" strokeWidth={2} />
                Hae
              </button>
            </form>

            {loadingModerationEvents ? (
              <p className="mt-4 text-sm text-[#574941]">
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
                          ? 'border-[#7E7A70]/50 bg-[#F7F6F3]'
                          : 'border-rose-300 bg-rose-50/70 opacity-85'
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
                                <HeartHandshake className="h-3 w-3" strokeWidth={2} />
                                Tuki &amp; mielenterveys
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-full border border-[#9E4B16]/30 bg-[#9E4B16]/10 px-2 py-0.5 text-xs font-semibold text-[#7c3910]">
                                Perhe &amp; harrastus
                              </span>
                            )}
                            {!evt.isActive && (
                              <span className="rounded-full border border-rose-300 bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-900">
                                Piilotettu
                              </span>
                            )}
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#574941]">
                            <span>{formatDateTimeFi(evt.startTime)}</span>
                            <span>
                              {evt.venueName}
                              {evt.municipality ? ` (${evt.municipality})` : ''}
                            </span>
                            <span>
                              Luokittelu:{' '}
                              <strong>{evt.classificationMethod}</strong>
                              {evt.classificationReason
                                ? ` — ${evt.classificationReason}`
                                : ''}
                            </span>
                          </div>

                          {evt.source === 'lahella' ? (
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-violet-900">
                              <span className="font-semibold">
                                Lähde: Lähellä.fi
                              </span>
                              <a
                                href={evt.url || buildLahellaAttributionUrl(evt.id)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 underline hover:text-violet-700"
                              >
                                Avaa Lähellä.fi-palvelussa
                                <ExternalLink className="h-3 w-3" strokeWidth={2} />
                              </a>
                            </div>
                          ) : evt.url ? (
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#9E4B16]">
                              <a
                                href={evt.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-semibold underline hover:text-[#7c3910]"
                              >
                                Avaa alkuperäinen sivu
                                <ExternalLink className="h-3 w-3" strokeWidth={2} />
                              </a>
                            </div>
                          ) : null}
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
                            className="min-h-11 rounded-xl border border-[#7E7A70] bg-white px-3 py-2 text-xs font-semibold text-[#2E211B] hover:bg-[#F0EEE9] disabled:opacity-50"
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
                            className={`inline-flex min-h-11 items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-50 ${
                              evt.isActive
                                ? 'border-rose-300 bg-white text-rose-800 hover:bg-rose-50'
                                : 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                            }`}
                          >
                            {evt.isActive ? (
                              <>
                                <EyeOff className="h-3.5 w-3.5" strokeWidth={2} />
                                Piilota
                              </>
                            ) : (
                              <>
                                <Eye className="h-3.5 w-3.5" strokeWidth={2} />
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
                  <p className="py-4 text-center text-sm text-[#574941]">
                    Hakuehdoilla ei löytynyt tapahtumia.
                  </p>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* VÄLILEHTI 5: VIANSELVITYS & GEMINI-TUKI */}
      {activeTab === 'duplicates' && (
        <TukiDuplicatesPanel refreshToken={refreshToken} />
      )}

      {activeTab === 'profiles' && (
        <TukiProfilesPanel refreshToken={refreshToken} />
      )}

      {activeTab === 'troubleshoot' && (
        <section className="mt-5 grid gap-5 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <div className="rounded-2xl border border-[#7E7A70]/50 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-2">
                <Bot className="h-5 w-5 text-[#9E4B16]" strokeWidth={2} />
                <h2 className="font-display text-lg font-bold text-[#2E211B]">
                  Kysy ratkaisua Gemini-tukiapurilta
                </h2>
              </div>
              <p className="mt-1 text-sm text-[#574941]">
                Tukiapuri saa automaattisesti tämänhetkisen tilannekuvan
                (tapahtumamäärät, syöteasetukset, viimeisimmät ajovirheet ja
                tarkistettavat paikat) ja kertoo suomeksi, mitä voit tehdä heti
                Tukikonsolissa ja milloin asia kannattaa eskaloida kehittäjälle.
                Salaisuuksia tai henkilötietoja ei lähetetä.
              </p>

              <div className="mt-3 flex flex-wrap gap-2">
                {PRESET_QUESTIONS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={askingAssistant}
                    onClick={() => void handleAskAssistant(preset)}
                    className="min-h-11 rounded-xl border border-[#7E7A70]/70 bg-[#F7F6F3] px-3 py-2 text-left text-xs font-medium text-[#2E211B] transition hover:border-[#9E4B16] hover:bg-white disabled:opacity-60"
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
                <label className="block text-xs font-semibold text-[#574941]">
                  Kuvaile ongelma tai kysymys omin sanoin
                  <textarea
                    rows={3}
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Esim. Miksi Espoon seurakunnan kerho ei näy haussa, tai mitä teen jos Lähellä.fi aikakatkeaa?"
                    className="mt-1 w-full rounded-xl border border-[#7E7A70] bg-[#F7F6F3] p-3 text-sm font-normal text-[#2E211B] placeholder:text-[#574941] focus:border-[#9E4B16] focus:bg-white"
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
                  <Send className="h-4 w-4" strokeWidth={2} />
                  {askingAssistant
                    ? 'Analysoidaan tilannekuvaa…'
                    : 'Kysy Gemini-tukiapurilta'}
                </button>
              </form>

              {diagnoseResult && (
                <div className="mt-5 rounded-2xl border border-[#7E7A70]/60 bg-[#F7F6F3] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          diagnoseResult.method === 'genai'
                            ? 'border-purple-300 bg-purple-100 text-purple-900'
                            : 'border-amber-300 bg-amber-100 text-amber-900'
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
                        {diagnoseResult.method === 'genai'
                          ? `Gemini API (${diagnoseResult.model})`
                          : 'Sääntöpohjainen varatila'}
                      </span>
                      <span className="text-xs text-[#574941]">
                        {formatDateTimeFi(diagnoseResult.generatedAt)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => void copyAnswer(diagnoseResult.answer)}
                      className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-[#7E7A70] bg-white px-3 py-1.5 text-xs font-semibold text-[#2E211B] hover:bg-[#F0EEE9]"
                    >
                      {copiedAnswer ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-700" strokeWidth={2} />
                          Kopioitu
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" strokeWidth={2} />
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

          <aside className="space-y-4">
            <div className="rounded-2xl border border-[#7E7A70]/50 bg-white p-4 shadow-xs">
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

            <div className="rounded-2xl border border-[#7E7A70]/50 bg-[#F0EEE9] p-4 text-xs text-[#2E211B]">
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
                  <strong>4. Vertaa muutoksia?</strong> Käytä
                  Rinnakkaisvertailu-välilehteä ja kopioi Markdown-raportti
                  kehittäjälle.
                </li>
              </ul>
            </div>
          </aside>
        </section>
      )}
    </main>
  )
}
