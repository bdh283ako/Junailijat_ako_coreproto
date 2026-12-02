'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  LocateFixed,
  Home,
  MapPin,
  MessageSquare,
  Navigation,
  User,
  Users,
  X,
} from 'lucide-react'
import { CommunityHubPanel, type HubSection } from './CommunityHubPanel'
import { DebugMonitorPanels, type FeedSourcesMeta } from './DebugMonitorPanels'
import { EventChatWindow } from './EventChatWindow'
import { ExpandedMapOverlay, type MapOverlaySource } from './ExpandedMapOverlay'
import { EventsTabPanel, type EventAgeQuickFilter } from './EventsTabPanel'
import { MapPeek } from './MapPeek'
import {
  FamiliesTabPanel,
  FamilyHomeCarousel,
  type FamilySubTab,
} from './FamiliesTabPanel'
import { FamilyMembersPanel } from './FamilyMembersPanel'
import { DEFAULT_PKS_COORDS, resolveCoordsTuple, resolveEventsForMap } from '@/lib/perhepiiri/mapGeoResolver'
import {
  DEFAULT_PKS_CITY,
  findNearestPksArea,
  isPksCityName,
  matchesTargetCities,
  PKS_ALL_CITIES,
  PKS_AREA_OPTIONS,
  PKS_CITIES,
  PKS_CITY_CENTERS,
  resolvePksAreaOption,
  type PksCityName,
} from '@/lib/perhepiiri/pksAreas'
import { PksMapView } from './PksMapView'
import { OrganizerCardModal } from './OrganizerCardModal'
import {
  resolveEventOrganizer,
  type OrganizerKind,
  type OrganizerSummary,
  type ResolvedEventOrganizer,
} from '@/lib/akocoreproto-antigravity/organizers-directory'
import { ProfileSettingsPanel } from './ProfileSettingsPanel'
import { StoreInspectorPanel } from './StoreInspectorPanel'
import { useEventsFeed, type EventFeedStatus } from './useEventsFeed'
import { useEventChatAndParticipations } from './hooks/useEventChatAndParticipations'
import { useFamilyProfileSync } from './useFamilyProfileSync'
import { useGoogleSession } from './useGoogleSession'
import { FamilyEnrollmentModal } from '@/components/FamilyEnrollmentModal'
import {
  isFamilyProfileComplete,
  useEnrollmentFlow,
  type PendingEnrollmentIntent,
} from '@/hooks/useEnrollmentFlow'
import {
  buildInviteUrl,
  calcDistanceKm,
  calcFamilyMatch,
  ChildItem,
  CloseRelativeItem,
  CoParentItem,
  DemoSelectionEvent,
  FamilyProfile,
  FloatingPos,
  generateInviteCode,
  inferAgeGroupsFromChildren,
  nowClock,
  ProfileSubView,
  TabKey,
  UserProfileState,
} from '@/lib/perhepiiri/protoData'

interface ApiFamilyProfile {
  id: string
  familyName: string
  area: string
  childrenSummary?: string
  bio?: string
  updatedAt: string
  likedByMe: boolean
  likedMe: boolean
  isMutualMatch: boolean
  passedByMe: boolean
  matchChannelId: string
  sharedExactCoords?: [number, number] | null
  hasCloseRelatives?: boolean
  closeRelativesSummary?: string
  interests?: string[]
  parentDisplayName?: string
  attendingEventId?: string
  isDemo?: boolean
}

type ScoredApiFamily = FamilyProfile &
  ApiFamilyProfile & {
    distanceKm: number
    match: ReturnType<typeof calcFamilyMatch>
  }

function parseApiFamily(value: unknown): ApiFamilyProfile {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Perheprofiilin vastaus ei kelpaa.')
  }
  const record = value as Record<string, unknown>
  if (
    typeof record.id !== 'string' ||
    typeof record.familyName !== 'string' ||
    typeof record.area !== 'string' ||
    typeof record.updatedAt !== 'string' ||
    typeof record.likedByMe !== 'boolean' ||
    typeof record.likedMe !== 'boolean' ||
    typeof record.isMutualMatch !== 'boolean' ||
    typeof record.passedByMe !== 'boolean' ||
    typeof record.matchChannelId !== 'string' ||
    (record.childrenSummary !== undefined && typeof record.childrenSummary !== 'string') ||
    (record.bio !== undefined && typeof record.bio !== 'string')
  ) {
    throw new Error('Perheprofiilin vastaus sisältää virheellisiä kenttiä.')
  }
  const rawShared = record.sharedExactCoords
  const sharedExactCoords: [number, number] | null =
    Array.isArray(rawShared) &&
    rawShared.length === 2 &&
    typeof rawShared[0] === 'number' &&
    typeof rawShared[1] === 'number' &&
    Number.isFinite(rawShared[0]) &&
    Number.isFinite(rawShared[1])
      ? [rawShared[0], rawShared[1]]
      : null

  return {
    id: record.id,
    familyName: record.familyName,
    area: record.area,
    updatedAt: record.updatedAt,
    likedByMe: record.likedByMe,
    likedMe: record.likedMe,
    isMutualMatch: record.isMutualMatch,
    passedByMe: record.passedByMe,
    matchChannelId: record.matchChannelId,
    sharedExactCoords,
    hasCloseRelatives: record.hasCloseRelatives === true,
    ...(typeof record.closeRelativesSummary === 'string'
      ? { closeRelativesSummary: record.closeRelativesSummary }
      : {}),
    interests: Array.isArray(record.interests)
      ? record.interests.filter((item): item is string => typeof item === 'string')
      : [],
    ...(typeof record.parentDisplayName === 'string'
      ? { parentDisplayName: record.parentDisplayName }
      : {}),
    ...(typeof record.attendingEventId === 'string'
      ? { attendingEventId: record.attendingEventId }
      : {}),
    isDemo: record.isDemo === true,
    ...(typeof record.childrenSummary === 'string'
      ? { childrenSummary: record.childrenSummary }
      : {}),
    ...(typeof record.bio === 'string' ? { bio: record.bio } : {}),
  }
}

function areApiFamilyProfilesEqual(
  current: ApiFamilyProfile[],
  next: ApiFamilyProfile[],
): boolean {
  return (
    current.length === next.length &&
    current.every((family, index) => {
      const candidate = next[index]
      return (
        family.id === candidate.id &&
        family.familyName === candidate.familyName &&
        family.area === candidate.area &&
        family.childrenSummary === candidate.childrenSummary &&
        family.bio === candidate.bio &&
        family.updatedAt === candidate.updatedAt &&
        family.likedByMe === candidate.likedByMe &&
        family.likedMe === candidate.likedMe &&
        family.isMutualMatch === candidate.isMutualMatch &&
        family.passedByMe === candidate.passedByMe &&
        family.matchChannelId === candidate.matchChannelId &&
        family.sharedExactCoords?.[0] === candidate.sharedExactCoords?.[0] &&
        family.sharedExactCoords?.[1] === candidate.sharedExactCoords?.[1] &&
        family.hasCloseRelatives === candidate.hasCloseRelatives &&
        family.closeRelativesSummary === candidate.closeRelativesSummary &&
        family.parentDisplayName === candidate.parentDisplayName &&
        family.attendingEventId === candidate.attendingEventId &&
        family.isDemo === candidate.isDemo &&
        (family.interests ?? []).join('|') === (candidate.interests ?? []).join('|')
      )
    })
  )
}

function getCoarseCity(area: string, fallbackCity: string): PksCityName {
  const resolvedArea = resolvePksAreaOption(area)
  if (resolvedArea) return resolvedArea.city
  const normalized = area.toLowerCase()
  return (
    PKS_CITIES.find((city) => normalized.includes(city.toLowerCase())) ??
    (isPksCityName(fallbackCity) ? fallbackCity : DEFAULT_PKS_CITY)
  )
}

function getFamilyMapCoords(
  family: Pick<ApiFamilyProfile, 'id' | 'area'>,
  city: PksCityName,
): [number, number] {
  const resolvedArea =
    resolvePksAreaOption(family.area) ??
    (family.id === 'bdh283' ? resolvePksAreaOption('Espoo • Leppävaara') : undefined)
  return resolvedArea?.coords ?? PKS_CITY_CENTERS[city]
}

function getAgeGroups(summary?: string): string[] {
  const normalized = (summary ?? '')
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, '')
  const matched = ['0-1v', '1-3v', '4-6v', '7-12v', '13+v'].filter((group) => {
    const digits = group.replace('v', '')
    return normalized.includes(group) || normalized.includes(digits)
  })
  if (normalized.includes('0-3')) {
    if (!matched.includes('0-1v')) matched.push('0-1v')
    if (!matched.includes('1-3v')) matched.push('1-3v')
  }
  return matched
}

function matchesEventAgeFilter(ageGroup: string | undefined, filter: EventAgeQuickFilter): boolean {
  if (filter === 'all') return true
  const normalized = (ageGroup || '').toLowerCase().trim()
  const isGeneral =
    !normalized ||
    normalized.includes('kaikki ikäryhmät') ||
    normalized.includes('koko perhe') ||
    normalized.includes('kaikenikäis') ||
    normalized.includes('all ages')

  if (filter === 'all-ages') return isGeneral

  if (filter === '0-1' && (normalized.includes('vauv') || normalized.includes('baby'))) {
    return true
  }
  if (filter === '1-3' && (normalized.includes('taaper') || normalized.includes('toddler'))) {
    return true
  }
  if (filter === '13-18') {
    if (normalized.includes('nuor') || normalized.includes('tein') || normalized.includes('13+')) {
      return true
    }
  }

  const [bucketMin, bucketMax] =
    filter === '0-1'
      ? [0, 1]
      : filter === '1-3'
        ? [1, 3]
        : filter === '4-6'
          ? [4, 6]
          : filter === '7-12'
            ? [7, 12]
            : [13, 18]

  const rangeMatches = Array.from(normalized.matchAll(/(\d{1,2})\s*[-–]\s*(\d{1,2})/g))
  if (rangeMatches.length > 0) {
    return rangeMatches.some(
      (match) => Number(match[1]) <= bucketMax && Number(match[2]) >= bucketMin,
    )
  }

  const underMatch = normalized.match(/alle\s+(\d{1,2})/)
  if (underMatch) {
    return Number(underMatch[1]) >= bucketMin
  }

  const plusMatch = normalized.match(/(\d{1,2})\s*\+/)
  if (plusMatch) {
    return Number(plusMatch[1]) <= bucketMax
  }

  return false
}

function getSourceStatusBadge(status: EventFeedStatus, sources: FeedSourcesMeta | null) {
  if (status === 'loading') {
    return {
      label: 'Ladataan tapahtumalähteitä...',
      className: 'bg-slate-100 text-slate-700 border-slate-200',
      dotClass: 'bg-slate-400 animate-pulse',
    }
  }

  if (status === 'fallback' || !sources) {
    return {
      label: 'Tapahtumasyöte ei vastaa (0 tapahtumaa)',
      className: 'bg-rose-50 text-rose-700 border-rose-200',
      dotClass: 'bg-rose-500',
    }
  }

  const seurakunnatCount = sources.seurakunnatCount ?? 0
  const isAgProvider = sources.provider === 'akocoreproto-antigravity'

  const activeSourceCount = [
    isAgProvider ? seurakunnatCount > 0 : sources.karoCount > 0,
    sources.lahellaCount > 0,
    sources.linkedEventsCount > 0,
  ].filter(Boolean).length

  const summaryParts = [
    `Linked Events (${sources.linkedEventsCount})`,
    `Lähellä.fi (${sources.lahellaCount})`,
    isAgProvider
      ? `Seurakunnat (${seurakunnatCount})`
      : `EventPulse (${sources.karoCount})`,
  ]

  if (activeSourceCount >= 2) {
    return {
      label: `Live-lähteet aktiivisia: ${summaryParts.join(' • ')}`,
      className:
        'bg-[var(--color-amber)]/10 text-[var(--color-ink)] border-[var(--color-amber)]/40',
      dotClass: 'bg-[var(--color-amber)]',
    }
  }

  if (activeSourceCount === 1) {
    return {
      label: `Osittainen syöte (1/3): ${summaryParts.join(' • ')}`,
      className:
        'bg-[var(--color-amber)]/10 text-[var(--color-ink)] border-[var(--color-amber)]/40',
      dotClass: 'bg-[var(--color-amber)]',
    }
  }

  return {
    label: 'Demo-varadata (0 tapahtumaa lähteistä)',
    className:
      'bg-[var(--color-amber)]/10 text-[var(--color-ink)] border-[var(--color-amber)]/40',
    dotClass: 'bg-[var(--color-amber)]',
  }
}

export default function PerheAppPrototypePage() {
  useEffect(() => {
    const previousTitle = document.title
    const isLocalhost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === '[::1]'
    const platform = isLocalhost ? 'localhost' : 'vercel'
    document.title = `[${platform}] Junailijat — perheiden tapahtumat`
    return () => {
      document.title = previousTitle
    }
  }, [])

  const [activeTab, setActiveTab] = useState<TabKey>('events')
  const [mapOverlaySource, setMapOverlaySource] = useState<MapOverlaySource | null>(null)
  const [profileSubView, setProfileSubView] = useState<ProfileSubView>('main')
  const [familySubTab, setFamilySubTab] = useState<FamilySubTab>('discover')

  const [hubInitialSection, setHubInitialSection] = useState<HubSection>('board')
  const [hubEventId, setHubEventId] = useState<string | null>(null)
  const [hubDirectTargetId, setHubDirectTargetId] = useState<string | null>(null)
  const [hubMountKey, setHubMountKey] = useState<number>(0)
  const [chatLastReadAt, setChatLastReadAt] = useState<Record<string, string>>({})
  const chatLastReadAtRef = useRef<Record<string, string>>({})
  const [chatReadError, setChatReadError] = useState<string | null>(null)

  const [eventAgeFilter, setEventAgeFilter] = useState<EventAgeQuickFilter>('all')
  const eventAgeFilterCustomizedRef = useRef(false)
  const [eventSearchQuery, setEventSearchQuery] = useState<string>('')
  const [ignoreDefaultPresetTemp, setIgnoreDefaultPresetTemp] = useState(false)
  const [onlyFavoriteOrganizers, setOnlyFavoriteOrganizers] = useState(false)
  const [favoriteOrganizerKeys, setFavoriteOrganizerKeys] = useState<Set<string>>(() => new Set())
  const [pendingOrganizerKey, setPendingOrganizerKey] = useState<string | null>(null)
  const [favoriteOrganizerError, setFavoriteOrganizerError] = useState<string | null>(null)
  const [selectedOrganizer, setSelectedOrganizer] = useState<ResolvedEventOrganizer | null>(null)
  const [serverNearbyParishes, setServerNearbyParishes] = useState<OrganizerSummary[]>([])
  const [serverAllParishes, setServerAllParishes] = useState<OrganizerSummary[]>([])

  const [inviteParentName, setInviteParentName] = useState('')
  const [inviteParentEmail, setInviteParentEmail] = useState('')
  const [inviteError, setInviteError] = useState('')
  const [inviteBanner, setInviteBanner] = useState<string | null>(null)
  const [previewInviteId, setPreviewInviteId] = useState<string | null>(null)
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null)

  const [newChildAge, setNewChildAge] = useState('')
  const [newChildGroup, setNewChildGroup] = useState('4-6v')
  const [childError, setChildError] = useState('')
  const [newRelativeRole, setNewRelativeRole] = useState('Isovanhempi')
  const [newRelativeNote, setNewRelativeNote] = useState('')

  const [transientResetToast, setTransientResetToast] = useState(false)

  const [showDemoMonitor, setShowDemoMonitor] = useState(true)
  const [showNerdDbFloat, setShowNerdDbFloat] = useState(true)
  const [debugPanelsEnabled, setDebugPanelsEnabled] = useState(false)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const [locationModalOpen, setLocationModalOpen] = useState(false)
  const [locationStatus, setLocationStatus] = useState<
    'idle' | 'locating' | 'ready' | 'saved' | 'denied' | 'unavailable' | 'error'
  >('idle')
  const [locationError, setLocationError] = useState('')
  const [locationDraftArea, setLocationDraftArea] = useState('Espoo • Leppävaara')
  const [locationDraftCoords, setLocationDraftCoords] = useState<[number, number] | null>(null)
  const [demoFloatPos, setDemoFloatPos] = useState<FloatingPos | null>(null)
  const [dbFloatPos, setDbFloatPos] = useState<FloatingPos | null>(null)
  const [chatFloatPos, setChatFloatPos] = useState<FloatingPos | null>(null)
  const accountMenuRef = useRef<HTMLDivElement>(null)
  const accountMenuTriggerRef = useRef<HTMLButtonElement>(null)

  const [demoSelections, setDemoSelections] = useState<DemoSelectionEvent[]>([
    { id: 'init-1', time: '--.--.--', action: 'OAUTH_CHECK', detail: 'checking /api/auth/session' },
  ])

  const [editingChildId, setEditingChildId] = useState<string | null>(null)
  const [editChildAge, setEditChildAge] = useState('')
  const [editChildGroup, setEditChildGroup] = useState('4-6v')

  const [editingRelativeId, setEditingRelativeId] = useState<string | null>(null)
  const [editRelativeRole, setEditRelativeRole] = useState('Isovanhempi')
  const [editRelativeNote, setEditRelativeNote] = useState('')

  const [latestMatch, setLatestMatch] = useState<FamilyProfile | null>(null)
  const [mapFocusCoords, setMapFocusCoords] = useState<[number, number] | null>(null)
  const [apiFamilyProfiles, setApiFamilyProfiles] = useState<ApiFamilyProfile[]>([])
  const [familyApiError, setFamilyApiError] = useState<string | null>(null)
  const [pendingFamilyLikeId, setPendingFamilyLikeId] = useState<string | null>(null)
  const [seenMatchIds, setSeenMatchIds] = useState<Set<string>>(() => new Set())
  const [seenMatchesHydrated, setSeenMatchesHydrated] = useState(false)
  const notifiedMatchIdsRef = useRef<Set<string>>(new Set())

  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const transientToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const recordDemoSelection = useCallback((action: string, detail: string) => {
    setDemoSelections((prev) => [
      {
        id: `sel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        time: nowClock(),
        action,
        detail,
      },
      ...prev.slice(0, 14),
    ])
  }, [])

  const {
    authStatus,
    currentUser,
    authRedirecting,
    authErrorMessage,
    startGoogleSignIn,
    signOutGoogleSession,
  } = useGoogleSession({ onLogSelection: recordDemoSelection })

  useEffect(() => {
    if (!accountMenuOpen) return

    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !accountMenuRef.current?.contains(event.target)) {
        setAccountMenuOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAccountMenuOpen(false)
        accountMenuTriggerRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [accountMenuOpen])

  useEffect(() => {
    const syncDebugPanelVisibility = () => {
      const debugValue = new URLSearchParams(window.location.search).get('debug')
      setDebugPanelsEnabled(debugValue === '1' || debugValue === 'true')
    }

    syncDebugPanelVisibility()
    window.addEventListener('popstate', syncDebugPanelVisibility)
    return () => window.removeEventListener('popstate', syncDebugPanelVisibility)
  }, [])

  useEffect(() => {
    if (!locationModalOpen) return
    const handleLocationEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLocationModalOpen(false)
    }
    document.addEventListener('keydown', handleLocationEscape)
    return () => document.removeEventListener('keydown', handleLocationEscape)
  }, [locationModalOpen])

  const {
    profile,
    setProfile,
    isHydrated: isProfileHydrated,
    profileSavedToast,
    dbSyncStatus,
    mongoInstanceLabel,
    mongoUpdatedAt,
    mongoRevision,
    dbFeedLog,
    attendingIds,
    setAttendingIds,
    dismissedIds,
    setDismissedIds,
    saveProfileFeedback,
    saveFamilyProfile,
    resetTransientData,
  } = useFamilyProfileSync({ currentUser })

  const { events, eventFeedStatus, eventFeedSources, eventFeedDebug, loadEventsFeed } =
    useEventsFeed({ onLogSelection: recordDemoSelection })

  const activeEventIds = useMemo(() => events.map((event) => event.id), [events])
  const eventChat = useEventChatAndParticipations({
    activeEventIds,
    currentUserEmail: currentUser?.email ?? '',
    currentUserName: currentUser?.displayName ?? '',
  })
  const refreshFamilyProfiles = useCallback(async () => {
    if (!currentUser) {
      setApiFamilyProfiles([])
      return
    }

    const response = await fetch('/api/families', { cache: 'no-store' })
    const payload: unknown = await response.json()
    if (!response.ok) {
      const message =
        payload &&
        typeof payload === 'object' &&
        'error' in payload &&
        typeof payload.error === 'string'
          ? payload.error
          : `Perheiden haku epäonnistui (HTTP ${response.status}).`
      throw new Error(message)
    }
    if (
      !payload ||
      typeof payload !== 'object' ||
      !('families' in payload) ||
      !Array.isArray(payload.families)
    ) {
      throw new Error('Perheiden hakuvastaus ei kelpaa.')
    }
    const nextProfiles = payload.families.map(parseApiFamily)
    setApiFamilyProfiles((current) =>
      areApiFamilyProfilesEqual(current, nextProfiles) ? current : nextProfiles,
    )
  }, [currentUser?.id])

  useEffect(() => {
    if (!currentUser) {
      setApiFamilyProfiles([])
      return
    }

    let cancelled = false
    let lastReportedError = ''
    const reportError = (error: unknown) => {
      if (cancelled) return
      const message =
        error instanceof Error ? error.message : 'Perheprofiilin synkronointi epäonnistui.'
      setFamilyApiError(message)
      if (message !== lastReportedError) {
        lastReportedError = message
        recordDemoSelection('FAMILY_API_ERROR', message)
      }
    }
    const loadFamilies = () =>
      refreshFamilyProfiles()
        .then(() => setFamilyApiError(null))
        .catch(reportError)
    void loadFamilies()
    const intervalId = window.setInterval(() => {
      void loadFamilies()
    }, 4000)
    return () => {
      cancelled = true
      window.clearInterval(intervalId)
    }
  }, [currentUser?.id, recordDemoSelection, refreshFamilyProfiles])

  const eventChatReadStorageKey = `shellproto-event-chat-last-read:${encodeURIComponent(
    eventChat.participantEmail.trim().toLowerCase() || 'demo',
  )}`

  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      const saved = window.localStorage.getItem(eventChatReadStorageKey)
      const parsed: unknown = saved ? JSON.parse(saved) : null
      const timestamps: Record<string, string> = {}
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        for (const [channelId, timestamp] of Object.entries(parsed)) {
          if (typeof timestamp === 'string') timestamps[channelId] = timestamp
        }
      }
      chatLastReadAtRef.current = timestamps
      setChatLastReadAt(timestamps)
      setChatReadError(null)
    } catch {
      chatLastReadAtRef.current = {}
      setChatLastReadAt({})
      setChatReadError('Lukukuittauksia ei voitu lukea selaimen tallennustilasta.')
    }
  }, [eventChatReadStorageKey])

  const markChatChannelRead = useCallback(
    (channelId: string) => {
      const next = {
        ...chatLastReadAtRef.current,
        [channelId]: new Date().toISOString(),
      }
      chatLastReadAtRef.current = next
      setChatLastReadAt(next)
      try {
        window.localStorage.setItem(eventChatReadStorageKey, JSON.stringify(next))
        setChatReadError(null)
      } catch {
        setChatReadError('Lukukuittausta ei voitu tallentaa selaimen tallennustilaan.')
      }
    },
    [eventChatReadStorageKey],
  )

  const activeChatLastMessageId = eventChat.messages.at(-1)?.id
  useEffect(() => {
    const channelId = eventChat.activeChannel?.id
    if (channelId?.startsWith('event:') || channelId?.startsWith('family:')) {
      markChatChannelRead(channelId)
    }
  }, [eventChat.activeChannel?.id, activeChatLastMessageId, markChatChannelRead])

  const ownGoingEventIds = useMemo(() => {
    const email = eventChat.participantEmail.trim().toLowerCase()
    return new Set(
      eventChat.participations
        .filter(
          (participation) =>
            participation.status === 'going' &&
            participation.participantEmail.trim().toLowerCase() === email,
        )
        .map((participation) => participation.eventId),
    )
  }, [eventChat.participantEmail, eventChat.participations])

  const matchedIds = useMemo(
    () => apiFamilyProfiles.filter((family) => family.isMutualMatch).map((family) => family.id),
    [apiFamilyProfiles],
  )

  const seenMatchesStorageKey = currentUser?.id
    ? `shellproto-seen-match-ids:${encodeURIComponent(currentUser.id)}`
    : null

  useEffect(() => {
    notifiedMatchIdsRef.current = new Set()
    if (!seenMatchesStorageKey || typeof window === 'undefined') {
      setSeenMatchIds(new Set())
      setSeenMatchesHydrated(false)
      return
    }
    try {
      const raw = window.localStorage.getItem(seenMatchesStorageKey)
      const parsed = raw ? (JSON.parse(raw) as unknown) : null
      const ids = Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        : []
      setSeenMatchIds(new Set(ids))
    } catch {
      setSeenMatchIds(new Set())
    } finally {
      setSeenMatchesHydrated(true)
    }
  }, [seenMatchesStorageKey])

  const markMatchesAsSeen = useCallback(
    (ids: readonly string[]) => {
      if (ids.length === 0) return
      setSeenMatchIds((prev) => {
        let changed = false
        const next = new Set(prev)
        for (const id of ids) {
          if (!next.has(id)) {
            next.add(id)
            changed = true
          }
        }
        if (!changed) return prev
        if (seenMatchesStorageKey && typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(seenMatchesStorageKey, JSON.stringify(Array.from(next)))
          } catch {
            // Ignore storage quota errors
          }
        }
        return next
      })
    },
    [seenMatchesStorageKey],
  )

  const unseenMatchIds = useMemo(
    () =>
      seenMatchesHydrated
        ? new Set(matchedIds.filter((id) => !seenMatchIds.has(id)))
        : new Set<string>(),
    [matchedIds, seenMatchIds, seenMatchesHydrated],
  )
  const mutualFamilyChannelIds = useMemo(
    () =>
      new Set(
        apiFamilyProfiles
          .filter((family) => family.isMutualMatch)
          .map((family) => family.matchChannelId),
      ),
    [apiFamilyProfiles],
  )

  const unreadChatChannelIds = useMemo(
    () =>
      new Set(
        eventChat.channels
          .filter((channel) => {
            if (!channel.id.startsWith('event:') && !channel.id.startsWith('family:')) {
              return false
            }
            if (channel.id.startsWith('family:') && !mutualFamilyChannelIds.has(channel.id)) {
              return false
            }
            if (
              channel.id.startsWith('event:') &&
              !ownGoingEventIds.has(channel.id.slice('event:'.length))
            ) {
              return false
            }
            if (
              channel.lastSenderEmail.trim().toLowerCase() ===
              eventChat.participantEmail.trim().toLowerCase()
            ) {
              return false
            }
            const lastMessageTime = Date.parse(channel.lastMessageAt)
            const lastReadAt = chatLastReadAt[channel.id]
            if (!lastReadAt) return true
            const lastReadTime = Date.parse(lastReadAt)
            return (
              Number.isNaN(lastReadTime) ||
              (!Number.isNaN(lastMessageTime) && lastMessageTime > lastReadTime)
            )
          })
          .map((channel) => channel.id),
      ),
    [
      eventChat.channels,
      eventChat.participantEmail,
      chatLastReadAt,
      ownGoingEventIds,
      mutualFamilyChannelIds,
    ],
  )

  const openHubChannel = useCallback(
    (
      targetSection: HubSection,
      opts?: { eventId?: string | null; directTargetId?: string | null },
    ) => {
      setHubInitialSection(targetSection)
      setHubEventId(opts?.eventId ?? null)
      setHubDirectTargetId(opts?.directTargetId ?? null)
      setHubMountKey((prev) => prev + 1)
      setActiveTab('hub')
      recordDemoSelection(
        'OPEN_HUB',
        `${targetSection}${opts?.eventId ? `:${opts.eventId}` : ''}${
          opts?.directTargetId ? `:${opts.directTargetId}` : ''
        }`,
      )
    },
    [recordDemoSelection],
  )

  useEffect(() => {
    if (typeof window === 'undefined') return
    setDemoFloatPos((prev) => prev ?? { x: Math.max(12, window.innerWidth - 336), y: 24 })
    setDbFloatPos((prev) => prev ?? { x: Math.max(12, window.innerWidth - 336), y: 268 })
    setChatFloatPos(
      (prev) =>
        prev ?? {
          x: Math.max(12, window.innerWidth - 336),
          y: Math.max(12, Math.min(180, window.innerHeight - 460)),
        },
    )
  }, [])

  const showTransientBanner = (message: string, ms = 3500) => {
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current)
    setInviteBanner(message)
    bannerTimerRef.current = setTimeout(() => setInviteBanner(null), ms)
  }

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current)
      if (transientToastTimerRef.current) clearTimeout(transientToastTimerRef.current)
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current)
    }
  }, [])

  const resetTransientDemoData = () => {
    resetTransientData()
    setLatestMatch(null)
    setMapFocusCoords(null)
    setEventAgeFilter('all')
    setEventSearchQuery('')
    setIgnoreDefaultPresetTemp(false)
    setDemoSelections([
      {
        id: `rst-${Date.now()}`,
        time: nowClock(),
        action: 'TRANSIENT_RESET',
        detail: 'no_db_write (swipes/matches/chat cleared)',
      },
    ])

    if (transientToastTimerRef.current) clearTimeout(transientToastTimerRef.current)
    setTransientResetToast(true)
    transientToastTimerRef.current = setTimeout(() => setTransientResetToast(false), 2500)
  }

  const openLocationModal = () => {
    setLocationDraftArea(profile.area)
    setLocationDraftCoords(
      profile.exactLocation
        ? [profile.exactLocation.lat, profile.exactLocation.lng]
        : null,
    )
    setLocationStatus(profile.exactLocation ? 'saved' : 'idle')
    setLocationError('')
    setLocationModalOpen(true)
  }

  const selectLocationArea = (nextArea: string) => {
    setLocationDraftArea(nextArea)
    setLocationDraftCoords(null)
    setLocationStatus('idle')
    setLocationError('')
  }

  const locateCurrentPosition = () => {
    if (!navigator.geolocation) {
      setLocationStatus('unavailable')
      setLocationError('Selainpaikannus ei ole saatavilla tässä laitteessa.')
      return
    }

    setLocationStatus('locating')
    setLocationError('')
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const coords: [number, number] = [position.coords.latitude, position.coords.longitude]
        const nearest = findNearestPksArea(coords)
        setLocationDraftCoords(coords)
        if (nearest) setLocationDraftArea(nearest.value)
        setLocationStatus('ready')
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          setLocationStatus('denied')
          setLocationError('Paikannuslupa evättiin. Voit valita alueen listasta.')
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          setLocationStatus('unavailable')
          setLocationError('Paikannus ei ole tällä hetkellä saatavilla.')
        } else {
          setLocationStatus('error')
          setLocationError('Paikannusta ei voitu suorittaa. Yritä uudelleen.')
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    )
  }

  const saveLocationSelection = () => {
    const area = PKS_AREA_OPTIONS.find((option) => option.value === locationDraftArea)
    if (!area) {
      setLocationStatus('error')
      setLocationError('Valitse kotialue pksAreas-listasta.')
      return
    }

    const nextProfile: UserProfileState = {
      ...profile,
      homeCity: area.city,
      area: area.value,
      homeCoords: locationDraftCoords ?? area.coords,
      locationSource: locationDraftCoords ? 'geolocation' : 'area',
      exactLocation: locationDraftCoords
        ? { lat: locationDraftCoords[0], lng: locationDraftCoords[1], source: 'geolocation' }
        : null,
    }
    setProfile(nextProfile)
    void saveProfileFeedback(nextProfile)
    setLocationStatus('saved')
    setLocationError('')
  }

  const safeEvents = Array.isArray(events) ? events : []
  const safeHomeCoords = useMemo(
    () => resolveCoordsTuple(profile.homeCoords, DEFAULT_PKS_COORDS),
    [profile.homeCoords],
  )

  const baseAreaSortedEvents = useMemo(() => {
    const resolved = resolveEventsForMap(safeEvents, safeHomeCoords)
    return resolved.all
      .map(({ event: evt, effectiveCoords, hasExactCoords, precision, district }) => ({
        ...evt,
        coords: effectiveCoords,
        hasExactCoords,
        precision,
        district,
        distanceKm: calcDistanceKm(safeHomeCoords, effectiveCoords),
      }))
      .filter((evt) => {
        if (evt.distanceKm > profile.filters.maxDistanceKm) return false
        const effectiveTargetCity = ignoreDefaultPresetTemp
          ? PKS_ALL_CITIES
          : profile.filters.targetCity
        if (!matchesTargetCities(evt.city, effectiveTargetCity)) {
          return false
        }
        return true
      })
      .sort((a, b) => a.distanceKm - b.distanceKm)
  }, [
    safeEvents,
    safeHomeCoords,
    profile.filters.maxDistanceKm,
    profile.filters.targetCity,
    ignoreDefaultPresetTemp,
  ])

  const activeAgeGroupsForEvents = useMemo(() => {
    if (!profile.defaultPreset.enabled || ignoreDefaultPresetTemp) return []
    if (profile.defaultPreset.useChildrenAgeInference && profile.children.length > 0) {
      return inferAgeGroupsFromChildren(profile.children)
    }
    return profile.filters.targetAgeGroups
  }, [
    profile.defaultPreset.enabled,
    profile.defaultPreset.useChildrenAgeInference,
    profile.children,
    profile.filters.targetAgeGroups,
    ignoreDefaultPresetTemp,
  ])

  const profileDefaultAgeQuickFilter = useMemo<EventAgeQuickFilter>(() => {
    if (!currentUser) return 'all'
    const sourceGroups =
      profile.defaultPreset.useChildrenAgeInference && profile.children.length > 0
        ? inferAgeGroupsFromChildren(profile.children)
        : profile.filters.targetAgeGroups
    const first = (sourceGroups[0] ?? '').toLowerCase().replace(/[–—]/g, '-').replace(/\s+/g, '')
    if (!first) return 'all'
    if (first.includes('0-1')) return '0-1'
    if (first.includes('1-3') || first.includes('0-3')) return '1-3'
    if (first.includes('4-6')) return '4-6'
    if (first.includes('7-12')) return '7-12'
    if (first.includes('13')) return '13-18'
    return 'all'
  }, [
    currentUser,
    profile.defaultPreset.useChildrenAgeInference,
    profile.children,
    profile.filters.targetAgeGroups,
  ])

  useEffect(() => {
    eventAgeFilterCustomizedRef.current = false
    setEventAgeFilter('all')
  }, [currentUser?.id])

  const normalizedEventQuery = eventSearchQuery.trim().toLowerCase()

  const handleToggleDefaultPreset = useCallback(() => {
    setIgnoreDefaultPresetTemp((prev) => {
      const nextIgnore = !prev
      if (nextIgnore) {
        eventAgeFilterCustomizedRef.current = true
        setEventAgeFilter('all')
      }
      return nextIgnore
    })
  }, [])

  const defaultPresetIsActive = profile.defaultPreset.enabled && !ignoreDefaultPresetTemp
  const matchesQuickEventFilters = (evt: (typeof baseAreaSortedEvents)[number]) => {
    if (!matchesEventAgeFilter(evt.ageGroup, eventAgeFilter)) return false
    if (normalizedEventQuery) {
      const haystack = [
        evt.title,
        evt.venue,
        evt.city,
        evt.district ?? '',
        evt.ageGroup,
        evt.price,
        evt.description ?? '',
      ]
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(normalizedEventQuery)) return false
    }
    return true
  }
  const ACTIVITY_STEMS: Record<string, readonly string[]> = {
    'liikunta & palloilu': ['liikunt', 'urheil', 'pallo', 'jumpp', 'parkour', 'kiipeil', 'tanssi'],
    'uinti & vesiliikunta': ['uinti', 'uim', 'vesi', 'uimahall'],
    'ulkoilu & leikkipuistot': ['ulkoil', 'puist', 'leikkipuist'],
    'luonto, retket & eläimet': ['luont', 'retk', 'metsä', 'eläin', 'poni', 'partio'],
    'musiikki & muskari': ['musiik', 'muskar', 'loru', 'laul', 'konsert'],
    'kirjasto, sadut & lukeminen': ['kirjast', 'satu', 'lukemis', 'tarin', 'lukukoir'],
    'teatteri, sirkus & esitykset': ['teatter', 'sirkus', 'esity', 'elokuv', 'nukketeatter'],
    'museot & kulttuuri': ['museo', 'näyttel', 'kulttuur', 'opastus'],
    'kuvataide, askartelu & kädentaidot': ['kuvataid', 'askartel', 'taide', 'työpaj', 'käsity', 'maala', 'keramiik'],
    'pelit, lautapelit & leikki': ['lautapel', 'pelikerh', 'leikk', 'peli', 'lego', 'rakentel'],
    'tiede, koodaus & digitaidot': ['tiede', 'koodau', 'ohjelmoin', 'robot', 'digitaid'],
    'ruoanlaitto & leivonta': ['ruoanlait', 'kokk', 'leivon', 'ruokapaj'],
    'perhekahvilat & vertaistuki': ['perhekahvil', 'kohtaamispaik', 'vertaistuk', 'perhekerh'],
    'kiertotalous & arjen apu': ['kiertotal', 'kierrät', 'kirpp', 'vaihtotor', 'ruoka-apu'],
  }

  const matchesDefaultPreset = (evt: {
    price?: string
    time?: string
    title: string
    ageGroup?: string
    tags?: string[]
    keywords?: string[]
    description?: string
  }) => {
    if (defaultPresetIsActive) {
      if (profile.defaultPreset.onlyFreeEvents && !/maksuton|free/i.test(evt.price || '')) {
        return false
      }
      if (
        profile.defaultPreset.weekendOrEveningFocus &&
        !/\b(?:la|su)\b|viikonlop|klo\s*(?:1[7-9]|2[0-2])\b|\bilta\b/i.test(
          `${evt.time || ''} ${evt.title}`,
        )
      ) {
        return false
      }
      if (eventAgeFilter === 'all' && activeAgeGroupsForEvents.length > 0) {
        const ageHaystack = [evt.ageGroup || '', ...(evt.tags ?? []), ...(evt.keywords ?? [])]
          .join(' ')
          .toLowerCase()
          .replace(/[–—]/g, '-')
        const isGeneral =
          !evt.ageGroup ||
          ageHaystack.includes('kaikenikäis') ||
          ageHaystack.includes('kaikki') ||
          ageHaystack.includes('koko perhe') ||
          ageHaystack.includes('all ages') ||
          ageHaystack.includes('lapset & perheet')
        const matchesAnyGroup = activeAgeGroupsForEvents.some((g) => {
          const norm = g.toLowerCase().trim()
          const clean = norm.replace('v', '').trim()
          if (norm.startsWith('0-1')) {
            return (
              ageHaystack.includes('0-1') ||
              ageHaystack.includes('0-3') ||
              ageHaystack.includes('vauv') ||
              ageHaystack.includes('baby')
            )
          }
          if (norm.startsWith('1-3')) {
            return (
              ageHaystack.includes('1-3') ||
              ageHaystack.includes('0-3') ||
              ageHaystack.includes('taaper') ||
              ageHaystack.includes('toddler')
            )
          }
          if (norm.startsWith('13')) {
            return (
              ageHaystack.includes('13-18') ||
              ageHaystack.includes('13+') ||
              ageHaystack.includes('nuoret') ||
              ageHaystack.includes('teinit')
            )
          }
          return ageHaystack.includes(clean) || ageHaystack.includes(norm)
        })
        if (!isGeneral && !matchesAnyGroup) {
          return false
        }
      }
    }
    return true
  }

  const countFavoriteActivityMatches = (evt: {
    title: string
    tags?: string[]
    keywords?: string[]
    description?: string
  }): number => {
    if (!defaultPresetIsActive || profile.defaultPreset.favoriteActivities.length === 0) return 0
    const evtTagsText = [
      ...(evt.tags ?? []),
      ...(evt.keywords ?? []),
      evt.title,
      evt.description ?? '',
    ]
      .join(' ')
      .toLowerCase()
    let hits = 0
    for (const act of profile.defaultPreset.favoriteActivities) {
      const actLower = act.trim().toLowerCase()
      const stems = ACTIVITY_STEMS[actLower]
      const matched = stems
        ? stems.some((stem) => evtTagsText.includes(stem))
        : (() => {
            const headWord = actLower.split('&')[0].trim()
            return (
              (headWord.length >= 3 && evtTagsText.includes(headWord)) ||
              evtTagsText.includes(actLower)
            )
          })()
      if (matched) hits += 1
    }
    return hits
  }

  const quickFilteredEvents = baseAreaSortedEvents.filter(matchesQuickEventFilters)
  const presetFilteredEvents = quickFilteredEvents
    .filter(matchesDefaultPreset)
    .sort((a, b) => {
      const favDiff = countFavoriteActivityMatches(b) - countFavoriteActivityMatches(a)
      if (favDiff !== 0) return favDiff
      return a.distanceKm - b.distanceKm
    })
  const defaultPresetFallback =
    defaultPresetIsActive && presetFilteredEvents.length === 0 && quickFilteredEvents.length > 0
  const baseFilteredSortedEvents = defaultPresetFallback
    ? quickFilteredEvents
    : presetFilteredEvents
  const filteredSortedEvents = onlyFavoriteOrganizers
    ? baseFilteredSortedEvents.filter((evt) => {
        const org = resolveEventOrganizer(evt)
        return org ? favoriteOrganizerKeys.has(org.organizerKey) : false
      })
    : baseFilteredSortedEvents

  useEffect(() => {
    let cancelled = false
    const lat = safeHomeCoords[0]
    const lon = safeHomeCoords[1]
    const maxDistanceKm = profile.filters.maxDistanceKm
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
      maxDistanceKm: String(maxDistanceKm),
    })

    void fetch(`/api/akocoreproto-antigravity/favorite-organizers?${params.toString()}`, {
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            ok?: boolean
            favoriteKeys?: string[]
            nearbyParishes?: OrganizerSummary[]
            allParishes?: OrganizerSummary[]
          } | null,
        ) => {
          if (cancelled || !data?.ok) return
          if (Array.isArray(data.favoriteKeys)) {
            setFavoriteOrganizerKeys(new Set(data.favoriteKeys))
            if (data.favoriteKeys.length === 0) setOnlyFavoriteOrganizers(false)
          }
          if (Array.isArray(data.nearbyParishes)) {
            setServerNearbyParishes(data.nearbyParishes)
          }
          if (Array.isArray(data.allParishes)) {
            setServerAllParishes(data.allParishes)
          }
        },
      )
      .catch(() => {
        // Non-blocking fallback: client directory remains available
      })

    return () => {
      cancelled = true
    }
  }, [currentUser?.id, safeHomeCoords[0], safeHomeCoords[1], profile.filters.maxDistanceKm])

  const handleToggleFavoriteOrganizer = useCallback(
    async (params: {
      organizerKey: string
      organizerName: string
      organizerKind: OrganizerKind
      municipality: string | null
      nextFavorite: boolean
    }) => {
      setFavoriteOrganizerError(null)
      setPendingOrganizerKey(params.organizerKey)

      // Optimistic update
      setFavoriteOrganizerKeys((prev) => {
        const next = new Set(prev)
        if (params.nextFavorite) next.add(params.organizerKey)
        else next.delete(params.organizerKey)
        if (next.size === 0) setOnlyFavoriteOrganizers(false)
        return next
      })

      try {
        const res = await fetch('/api/akocoreproto-antigravity/favorite-organizers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            organizerKey: params.organizerKey,
            organizerName: params.organizerName,
            organizerKind: params.organizerKind,
            municipality: params.municipality,
            favorite: params.nextFavorite,
          }),
        })
        const data = (await res.json()) as {
          ok?: boolean
          favoriteKeys?: string[]
          error?: string
        }
        if (!res.ok || !data.ok) {
          throw new Error(data.error || `HTTP ${res.status}`)
        }
        if (Array.isArray(data.favoriteKeys)) {
          setFavoriteOrganizerKeys(new Set(data.favoriteKeys))
          if (data.favoriteKeys.length === 0) setOnlyFavoriteOrganizers(false)
        }
        recordDemoSelection(
          'FAVORITE_ORGANIZER',
          `${params.organizerName} -> ${params.nextFavorite ? 'FAVORITED' : 'REMOVED'}`,
        )
      } catch (error) {
        // Revert optimistic update
        setFavoriteOrganizerKeys((prev) => {
          const next = new Set(prev)
          if (params.nextFavorite) next.delete(params.organizerKey)
          else next.add(params.organizerKey)
          return next
        })
        setFavoriteOrganizerError(
          error instanceof Error ? error.message : 'Suosikkijärjestäjän tallennus epäonnistui.',
        )
      } finally {
        setPendingOrganizerKey(null)
      }
    },
    [recordDemoSelection],
  )

  const mapPresetFilteredEvents = useMemo(
    () => (defaultPresetIsActive ? safeEvents.filter(matchesDefaultPreset) : safeEvents),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [safeEvents, defaultPresetIsActive, profile.defaultPreset, activeAgeGroupsForEvents],
  )
  const mapDefaultPresetFallback =
    defaultPresetIsActive && mapPresetFilteredEvents.length === 0 && safeEvents.length > 0
  const mapEventsForView = mapDefaultPresetFallback ? safeEvents : mapPresetFilteredEvents

  const hasActiveQuickEventFilter =
    eventAgeFilter !== 'all' || normalizedEventQuery.length > 0 || onlyFavoriteOrganizers

  const sourceBadge = getSourceStatusBadge(eventFeedStatus, eventFeedSources)

  const familiesWithDistance: ScoredApiFamily[] = useMemo(
    () =>
      apiFamilyProfiles.map((family) => {
        const resolvedArea = resolvePksAreaOption(family.area)
        const city = resolvedArea?.city ?? getCoarseCity(family.area, profile.homeCity)
        const regionalAreaLabel = resolvedArea?.value ?? family.area
        const famCoords =
          family.sharedExactCoords ?? resolvedArea?.coords ?? getFamilyMapCoords(family, city)
        const distanceKm = calcDistanceKm(safeHomeCoords, famCoords)
        const familyProfile: FamilyProfile = {
          id: family.id,
          name: family.familyName,
          parentDisplayName: family.parentDisplayName,
          area: regionalAreaLabel,
          city,
          coords: famCoords,
          childrenAges: family.childrenSummary || 'Ikäryhmää ei ilmoitettu',
          ageGroups: getAgeGroups(family.childrenSummary),
          bio: family.bio || '',
          interests: family.interests ?? [],
          attendingEventId: family.attendingEventId,
          hasCloseRelatives: family.hasCloseRelatives === true,
          closeRelativesSummary: family.closeRelativesSummary ?? undefined,
          sharedExactCoords: family.sharedExactCoords ?? null,
          isDemo: family.isDemo === true,
        }
        const match = calcFamilyMatch(profile, familyProfile, distanceKm, attendingIds)
        return {
          ...family,
          ...familyProfile,
          distanceKm,
          match,
        }
      }),
    [apiFamilyProfiles, profile, safeHomeCoords, attendingIds],
  )

  const filteredDeck = familiesWithDistance
    .filter((fam) => {
      if (!profile.privacy.discoverable) return false
      if (
        fam.passedByMe ||
        fam.likedByMe ||
        dismissedIds.includes(fam.id) ||
        matchedIds.includes(fam.id)
      ) {
        return false
      }
      if (fam.distanceKm > profile.filters.maxDistanceKm) return false
      if (!matchesTargetCities(fam.city, profile.filters.targetCity)) {
        return false
      }
      if (profile.filters.targetAgeGroups.length > 0) {
        const hasMatchingAge = fam.ageGroups.some((g) =>
          profile.filters.targetAgeGroups.includes(g),
        )
        if (!hasMatchingAge) return false
      }
      return true
    })
    .sort((a, b) => b.match.percent - a.match.percent)

  const currentCard = filteredDeck[0]
  const matchedFamilies = useMemo(
    () => familiesWithDistance.filter((family) => family.isMutualMatch),
    [familiesWithDistance],
  )
  const likedPendingFamilies = useMemo(
    () =>
      familiesWithDistance.filter(
        (family) => family.likedByMe && !family.isMutualMatch && !family.passedByMe,
      ),
    [familiesWithDistance],
  )
  const hiddenFamilies = useMemo(
    () => familiesWithDistance.filter((family) => family.passedByMe),
    [familiesWithDistance],
  )
  const homeFamilyCards = filteredDeck.length > 0 ? filteredDeck : matchedFamilies
  const isShowingMatchesFallback = filteredDeck.length === 0 && matchedFamilies.length > 0
  const visibleMapFamilies =
    activeTab === 'families' && familySubTab === 'matches' ? matchedFamilies : filteredDeck
  const syncInferredAges = (prev: UserProfileState, nextChildren: ChildItem[]): string[] => {
    if (!prev.defaultPreset.useChildrenAgeInference) {
      return prev.filters.targetAgeGroups
    }
    const inferred = inferAgeGroupsFromChildren(nextChildren)
    return inferred.length > 0 ? inferred : prev.filters.targetAgeGroups
  }

  const deliverCoParentInviteEmail = async (params: {
    toEmail: string
    inviteeName: string
    inviteCode: string
    isResend?: boolean
  }) => {
    try {
      const res = await fetch('/api/akocoreproto-antigravity/email/invite-coparent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toEmail: params.toEmail,
          inviteeName: params.inviteeName,
          inviterName: profile.familyName || 'PerhePiiri-käyttäjä',
          familyName: profile.familyName || 'Perheprofiili',
          inviteCode: params.inviteCode,
        }),
      })
      const json = (await res.json()) as {
        ok?: boolean
        mode?: 'resend' | 'log-only'
        from?: string
        error?: string
      }
      if (!res.ok) {
        if (res.status === 401) {
          showTransientBanner(
            `Kutsu luotu (${params.inviteCode}). Kirjaudu sisään lähettääksesi oikean sähköpostin.`,
            5000,
          )
          return
        }
        showTransientBanner(
          `Kutsu luotu (${params.inviteCode}), mutta sähköpostin lähetys epäonnistui: ${json.error || `HTTP ${res.status}`}`,
          6000,
        )
        return
      }
      if (json.mode === 'resend') {
        showTransientBanner(
          params.isResend
            ? `Uusi kutsusähköposti lähetetty osoitteeseen ${params.toEmail} (${params.inviteCode})`
            : `Kutsusähköposti lähetetty osoitteeseen ${params.toEmail} (${params.inviteCode})`,
          5000,
        )
      } else {
        showTransientBanner(
          `Kutsu luotu (${params.inviteCode}) — sähköposti lokitilassa (RESEND_API_KEY puuttuu).`,
          5000,
        )
      }
    } catch {
      showTransientBanner(
        `Kutsu luotu (${params.inviteCode}), sähköpostipalveluun ei saatu yhteyttä.`,
        5000,
      )
    }
  }

  const sendCoParentInvite = () => {
    const email = inviteParentEmail.trim().toLowerCase()
    const name = inviteParentName.trim() || 'Toinen vanhempi'

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setInviteError('Syötä kelvollinen sähköpostiosoite (esim. puoliso@esimerkki.fi).')
      return
    }
    if (profile.coParents.some((p) => p.email.toLowerCase() === email)) {
      setInviteError('Tälle sähköpostiosoitteelle on jo lähetetty kutsu.')
      return
    }

    setInviteError('')
    const newInvite: CoParentItem = {
      id: `cp-${Date.now()}`,
      name,
      email,
      status: 'pending',
      invitedAt: new Date().toLocaleTimeString('fi-FI', { hour: '2-digit', minute: '2-digit' }),
      inviteCode: generateInviteCode(),
    }

    setProfile((prev) => ({ ...prev, coParents: [...prev.coParents, newInvite] }))
    setInviteParentName('')
    setInviteParentEmail('')
    setPreviewInviteId(newInvite.id)
    recordDemoSelection('COPARENT_INVITE', `${newInvite.inviteCode} (pending)`)
    showTransientBanner(`Lähetetään kutsusähköpostia osoitteeseen ${email} (${newInvite.inviteCode})…`, 4000)
    void deliverCoParentInviteEmail({
      toEmail: email,
      inviteeName: name,
      inviteCode: newInvite.inviteCode,
    })
  }

  const simulateAcceptCoParent = (id: string) => {
    const target = profile.coParents.find((p) => p.id === id)
    setProfile((prev) => ({
      ...prev,
      coParents: prev.coParents.map((p) => (p.id === id ? { ...p, status: 'accepted' } : p)),
    }))
    recordDemoSelection('COPARENT_ACCEPT', target ? `${target.inviteCode} -> accepted` : 'accepted')
    showTransientBanner('✅ Kutsuttu vanhempi liitetty perheprofiiliin (demo)!')
  }

  const resendCoParentInvite = (id: string) => {
    const target = profile.coParents.find((p) => p.id === id)
    if (!target) return
    const nowTime = new Date().toLocaleTimeString('fi-FI', { hour: '2-digit', minute: '2-digit' })
    const nextCode = generateInviteCode()
    setProfile((prev) => ({
      ...prev,
      coParents: prev.coParents.map((p) =>
        p.id === id ? { ...p, invitedAt: nowTime, inviteCode: nextCode } : p,
      ),
    }))
    setPreviewInviteId(id)
    recordDemoSelection('COPARENT_RESEND', nextCode)
    showTransientBanner(`Lähetetään uutta kutsua osoitteeseen ${target.email} (${nextCode})…`, 4000)
    void deliverCoParentInviteEmail({
      toEmail: target.email,
      inviteeName: target.name,
      inviteCode: nextCode,
      isResend: true,
    })
  }

  const removeCoParent = (id: string) => {
    const target = profile.coParents.find((p) => p.id === id)
    if (previewInviteId === id) setPreviewInviteId(null)
    setProfile((prev) => ({
      ...prev,
      coParents: prev.coParents.filter((p) => p.id !== id),
    }))
    recordDemoSelection('COPARENT_REMOVE', target ? target.inviteCode : 'removed')
  }

  const copyInviteLink = async (invite: CoParentItem) => {
    const link = buildInviteUrl(invite)
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(link)
      } catch {
        // Ohitetaan leikepöydän rajoitukset
      }
    }
    recordDemoSelection('INVITE_COPY', invite.inviteCode)
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current)
    setCopiedInviteId(invite.id)
    copiedTimerRef.current = setTimeout(() => setCopiedInviteId(null), 2500)
  }

  const addChild = () => {
    const trimmed = newChildAge.trim()
    if (!trimmed) {
      setChildError('Syötä lapsen ikä (esim. 3 v).')
      return
    }
    setChildError('')
    setProfile((prev) => {
      const nextChildren = [
        ...prev.children,
        { id: `c-${Date.now()}`, ageLabel: trimmed, group: newChildGroup },
      ]
      return {
        ...prev,
        children: nextChildren,
        filters: {
          ...prev.filters,
          targetAgeGroups: syncInferredAges(prev, nextChildren),
        },
      }
    })
    setNewChildAge('')
  }

  const startEditChild = (child: ChildItem) => {
    setEditingChildId(child.id)
    setEditChildAge(child.ageLabel)
    setEditChildGroup(child.group)
  }

  const saveEditChild = (id: string) => {
    if (!editChildAge.trim()) return
    setProfile((prev) => {
      const nextChildren = prev.children.map((c) =>
        c.id === id ? { ...c, ageLabel: editChildAge.trim(), group: editChildGroup } : c,
      )
      return {
        ...prev,
        children: nextChildren,
        filters: {
          ...prev.filters,
          targetAgeGroups: syncInferredAges(prev, nextChildren),
        },
      }
    })
    setEditingChildId(null)
  }

  const removeChild = (id: string) => {
    if (editingChildId === id) setEditingChildId(null)
    setProfile((prev) => {
      const nextChildren = prev.children.filter((c) => c.id !== id)
      return {
        ...prev,
        children: nextChildren,
        filters: {
          ...prev.filters,
          targetAgeGroups: syncInferredAges(prev, nextChildren),
        },
      }
    })
  }

  const addCloseRelative = () => {
    setProfile((prev) => ({
      ...prev,
      closeRelatives: [
        ...prev.closeRelatives,
        {
          id: `r-${Date.now()}`,
          relationLabel: newRelativeRole,
          note: newRelativeNote.trim() || 'Läheinen perheenjäsen',
        },
      ],
    }))
    setNewRelativeNote('')
  }

  const startEditRelative = (rel: CloseRelativeItem) => {
    setEditingRelativeId(rel.id)
    setEditRelativeRole(rel.relationLabel)
    setEditRelativeNote(rel.note)
  }

  const saveEditRelative = (id: string) => {
    setProfile((prev) => ({
      ...prev,
      closeRelatives: prev.closeRelatives.map((r) =>
        r.id === id
          ? {
              ...r,
              relationLabel: editRelativeRole,
              note: editRelativeNote.trim() || 'Läheinen perheenjäsen',
            }
          : r,
      ),
    }))
    setEditingRelativeId(null)
  }

  const removeCloseRelative = (id: string) => {
    if (editingRelativeId === id) setEditingRelativeId(null)
    setProfile((prev) => ({
      ...prev,
      closeRelatives: prev.closeRelatives.filter((r) => r.id !== id),
    }))
  }

  const toggleDatabaseParticipation = useCallback(
    async (eventId: string, eventTitle: string) => {
      const result = await eventChat.toggleParticipation(eventId, eventTitle)
      if (!result) return false

      const isGoing = result === 'going'
      setAttendingIds((current) => {
        const alreadyGoing = current.includes(eventId)
        if (alreadyGoing === isGoing) return current
        return isGoing ? [...current, eventId] : current.filter((id) => id !== eventId)
      })
      recordDemoSelection('EVENT_ATTENDANCE', `${eventId} -> ${isGoing ? 'GOING' : 'SKIPPED'}`)
      return result
    },
    [eventChat.toggleParticipation, recordDemoSelection],
  )

  const ensureEventParticipation = useCallback(
    async (eventId: string, eventTitle: string) => {
      if (eventChat.joinedEventIdSet.has(eventId)) return
      const result = await toggleDatabaseParticipation(eventId, eventTitle)
      if (result !== 'going') {
        throw new Error(eventChat.participationError || 'Tapahtumaan liittyminen epäonnistui.')
      }
    },
    [eventChat.joinedEventIdSet, eventChat.participationError, toggleDatabaseParticipation],
  )

  const openPersistedEventChat = useCallback(
    (eventId: string, eventTitle: string) => {
      if (debugPanelsEnabled) {
        eventChat.setActiveChannel({ id: `event:${eventId}`, title: eventTitle })
      } else {
        openHubChannel('event_chat', { eventId })
      }
      recordDemoSelection('EVENT_CHAT_OPEN', eventId)
    },
    [debugPanelsEnabled, eventChat.setActiveChannel, openHubChannel, recordDemoSelection],
  )

  const fulfillPendingIntent = useCallback(
    async (intent: PendingEnrollmentIntent) => {
      switch (intent.type) {
        case 'join_event': {
          const eventTitle =
            intent.eventTitle ??
            events.find((event) => event.id === intent.eventId)?.title ??
            intent.eventId
          await ensureEventParticipation(intent.eventId, eventTitle)
          break
        }
        case 'open_event_chat': {
          const eventTitle =
            intent.eventTitle ??
            events.find((event) => event.id === intent.eventId)?.title ??
            intent.eventId
          await ensureEventParticipation(intent.eventId, eventTitle)
          openPersistedEventChat(intent.eventId, eventTitle)
          break
        }
        case 'switch_tab':
          if (intent.tab === 'families') {
            setActiveTab('families')
            recordDemoSelection('TAB_SELECT', 'families')
          } else {
            openHubChannel('event_chat')
            recordDemoSelection('TAB_SELECT', 'hub')
          }
          break
      }
    },
    [events, ensureEventParticipation, openHubChannel, openPersistedEventChat, recordDemoSelection],
  )

  const enrollmentFlow = useEnrollmentFlow({
    authStatus,
    currentUser,
    profile,
    isProfileHydrated,
    saveFamilyProfile,
    startGoogleSignIn,
    onFulfillPendingIntent: fulfillPendingIntent,
  })

  const handleSwipe = (
    liked: boolean,
    selectedCard: ScoredApiFamily | undefined = currentCard,
  ) => {
    if (!selectedCard) return
    if (pendingFamilyLikeId !== null) return
    if (!currentUser) {
      setFamilyApiError('Kirjaudu sisään ennen perheiden selaamista.')
      return
    }

    setPendingFamilyLikeId(selectedCard.id)
    void (async () => {
      try {
        const response = await fetch('/api/match', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            toFamilyId: selectedCard.id,
            action: liked ? 'liked' : 'passed',
          }),
        })
        const payload: unknown = await response.json()
        if (!response.ok) {
          const message =
            payload &&
            typeof payload === 'object' &&
            'error' in payload &&
            typeof payload.error === 'string'
              ? payload.error
              : `Perhevalinnan tallennus epäonnistui (HTTP ${response.status}).`
          throw new Error(message)
        }
        if (!payload || typeof payload !== 'object' || !('match' in payload)) {
          throw new Error('Perhevalinnan palvelinvastaus ei kelpaa.')
        }
        setFamilyApiError(null)
        await refreshFamilyProfiles()
        if (liked && payload.match === true) {
          notifiedMatchIdsRef.current.add(selectedCard.id)
          setLatestMatch(selectedCard)
          recordDemoSelection('FAMILY_MATCH', selectedCard.id)
        } else {
          recordDemoSelection(liked ? 'FAMILY_LIKE' : 'SWIPE_PASS', selectedCard.id)
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Perhevalinnan tallennus epäonnistui.'
        setFamilyApiError(message)
        recordDemoSelection('FAMILY_API_ERROR', message)
      } finally {
        setPendingFamilyLikeId(null)
      }
    })()
  }

  const handleManageMatch = (familyId: string, action: 'unmatch' | 'unhide') => {
    if (!currentUser || pendingFamilyLikeId) return
    setPendingFamilyLikeId(familyId)
    void (async () => {
      try {
        const response = await fetch('/api/match', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ toFamilyId: familyId, action }),
        })
        const payload: unknown = await response.json()
        if (!response.ok) {
          const message =
            payload &&
            typeof payload === 'object' &&
            'error' in payload &&
            typeof payload.error === 'string'
              ? payload.error
              : `Perhemätsin päivitys epäonnistui (HTTP ${response.status}).`
          throw new Error(message)
        }
        const sharedIds = profile.privacy.sharedExactLocationFamilyIds ?? []
        if (sharedIds.includes(familyId)) {
          const nextIds = sharedIds.filter((id) => id !== familyId)
          const nextProfile: UserProfileState = {
            ...profile,
            privacy: {
              ...profile.privacy,
              shareExactLocationAfterMatch: nextIds.length > 0,
              sharedExactLocationFamilyIds: nextIds,
            },
          }
          setProfile(nextProfile)
          void saveProfileFeedback(nextProfile)
        }
        if (latestMatch?.id === familyId) {
          setLatestMatch(null)
        }
        if (action === 'unmatch') {
          notifiedMatchIdsRef.current.delete(familyId)
          setSeenMatchIds((prev) => {
            if (!prev.has(familyId)) return prev
            const next = new Set(prev)
            next.delete(familyId)
            if (seenMatchesStorageKey && typeof window !== 'undefined') {
              try {
                window.localStorage.setItem(seenMatchesStorageKey, JSON.stringify(Array.from(next)))
              } catch {
                // Ignore storage quota errors
              }
            }
            return next
          })
        }
        setFamilyApiError(null)
        await refreshFamilyProfiles()
        recordDemoSelection('FAMILY_MATCH_MANAGE', `${familyId} -> ${action.toUpperCase()}`)
      } catch (error) {
        setFamilyApiError(
          error instanceof Error ? error.message : 'Perhemätsin päivitys epäonnistui.',
        )
      } finally {
        setPendingFamilyLikeId(null)
      }
    })()
  }

  // Notify match recipient automatically when polling/login discovers an unseen mutual match
  useEffect(() => {
    if (!currentUser || !seenMatchesHydrated || unseenMatchIds.size === 0) return
    if (activeTab === 'families') {
      markMatchesAsSeen(Array.from(unseenMatchIds))
      return
    }
    const newlyDiscovered = matchedFamilies.find(
      (family) => unseenMatchIds.has(family.id) && !notifiedMatchIdsRef.current.has(family.id),
    )
    if (!newlyDiscovered) return
    notifiedMatchIdsRef.current.add(newlyDiscovered.id)
    setLatestMatch(newlyDiscovered)
    recordDemoSelection('FAMILY_MATCH_RECEIVED', newlyDiscovered.id)
  }, [
    activeTab,
    currentUser,
    markMatchesAsSeen,
    matchedFamilies,
    recordDemoSelection,
    seenMatchesHydrated,
    unseenMatchIds,
  ])

  const openOnMap = (coords: [number, number], label = 'coords') => {
    if (label === 'events-map-peek' || label === 'families-map-peek') {
      const source = label === 'events-map-peek' ? 'events' : 'families'
      setMapOverlaySource(source)
      recordDemoSelection('MAP_PEEK_EXPAND', source)
      return
    }

    if (label.startsWith('match-area:') || label.startsWith('match-exact:')) {
      const targetFamilyId = label.split(':')[1]
      const targetFamily = matchedFamilies.find((family) => family.id === targetFamilyId)
      if (
        targetFamily &&
        profile.filters.targetCity !== PKS_ALL_CITIES &&
        targetFamily.city !== profile.filters.targetCity
      ) {
        setProfile((prev) => ({
          ...prev,
          filters: { ...prev.filters, targetCity: PKS_ALL_CITIES },
        }))
      }
    }

    setMapFocusCoords(resolveCoordsTuple(coords, safeHomeCoords))
    setActiveTab('map')
    recordDemoSelection('MAP_FOCUS', label)
  }

  const closeMapOverlay = useCallback(() => setMapOverlaySource(null), [])

  const handleResetMapBounds = useCallback(() => {
    setMapFocusCoords(null)
    recordDemoSelection('MAP_HOME_ZOOM', 'PKS_SEUTULA_BOUNDS')
  }, [recordDemoSelection])

  const totalParentsCount = 1 + profile.coParents.length
  const activePreviewInvite = profile.coParents.find((p) => p.id === previewInviteId) ?? null
  const latestDbEntry = dbFeedLog[0] ?? null
  const requestProtectedTab = useCallback(
    (tab: 'families' | 'conversations') => {
      enrollmentFlow.requireEnrolledAction({ type: 'switch_tab', tab }, () => {
        if (tab === 'families') {
          setActiveTab('families')
          recordDemoSelection('TAB_SELECT', 'families')
        } else {
          openHubChannel('event_chat')
          recordDemoSelection('TAB_SELECT', 'hub')
        }
      })
    },
    [enrollmentFlow.requireEnrolledAction, openHubChannel, recordDemoSelection],
  )

  const protectedTabPrompt = (tab: 'families' | 'conversations' | 'profile') => {
    const isAuthenticated = authStatus === 'authenticated'
    const copy =
      tab === 'conversations'
        ? {
            badge: 'Yhteisö',
            title: 'Osallistu perheiden yhteisöön ja keskusteluihin',
            body: 'Yhteisössä voit keskustella tapahtumachateissa, huonepalstalla nimimerkillä, kahdenkeskisissä perhemätsien chateissa sekä hyödyntää PerhePiirin AI-apuria.',
          }
        : tab === 'profile'
          ? {
              badge: 'Profiili',
              title: 'Luo oma perheprofiili',
              body: 'Profiilissa hallitset kotisijaintia, lasten ikäryhmiä, kiinnostuksen kohteita, näkyvyyttä sekä omia GDPR-tietosuoja-asetuksiasi.',
            }
          : {
              badge: 'Perheet',
              title: 'Löydä sopivaa seuraa lähialueelta',
              body: 'Selaa lähialueen perheitä lasten iän ja yhteisten kiinnostuksen kohteiden perusteella. Yksityiskeskustelu avautuu vasta molemminpuolisen hyväksynnän jälkeen.',
            }

    return (
      <section className="mx-auto my-8 max-w-lg rounded-3xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 text-center shadow-xs">
        <span className="inline-flex items-center rounded-full border border-[#2F5D50]/35 bg-[var(--color-accent-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--color-on-accent-soft)]">
          {copy.badge}
        </span>
        <h2 className="mt-2.5 text-base font-bold text-[var(--color-ink)]">{copy.title}</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--color-ink-muted)]">{copy.body}</p>
        {tab !== 'profile' && (
          <div className="mt-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] px-4 py-3 text-left text-xs leading-relaxed text-[var(--color-ink-muted)]">
            <p className="font-bold text-[var(--color-ink)]">Luo oma perheprofiili</p>
            <p className="mt-1">
              Profiilissa hallitset kotisijaintia, lasten ikäryhmiä, kiinnostuksen kohteita,
              näkyvyyttä sekä omia GDPR-tietosuoja-asetuksiasi.
            </p>
          </div>
        )}
        <p className="mt-3 text-xs text-[var(--color-ink-muted)]">
          {isAuthenticated
            ? 'Täydennä perheprofiilisi, niin pääset käyttämään kaikkia toimintoja.'
            : 'Kirjaudu Google-tilillä ja viimeistele perheprofiilisi jatkaaksesi.'}
        </p>
        <div className="mt-4 flex flex-col items-center gap-2.5">
          <button
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--color-accent)] px-5 py-2.5 text-xs font-bold text-white transition hover:brightness-95"
            onClick={() =>
              requestProtectedTab(tab === 'conversations' ? 'conversations' : 'families')
            }
            type="button"
          >
            {isAuthenticated ? 'Täydennä perheprofiili' : 'Kirjaudu Google-tilillä ja jatka'}
          </button>
          {!isAuthenticated && (
            <Link
              href="/tietosuoja"
              className="text-[11px] font-medium text-[var(--color-ink-muted)] underline decoration-[var(--color-border)] underline-offset-2 hover:text-[var(--color-ink)]"
            >
              Lue tietosuojaseloste (luonnos)
            </Link>
          )}
        </div>
      </section>
    )
  }

  return (
    <div
      className={`min-h-dvh w-full overflow-x-hidden px-3.5 py-0 flex justify-center items-center sm:px-6 md:py-5 transition-colors ${
        debugPanelsEnabled ? 'bg-violet-950' : 'bg-zinc-900'
      }`}
    >
      <div
        className={`mx-auto flex h-dvh w-full min-w-0 max-w-[430px] flex-col overflow-hidden border-x bg-slate-50 shadow-2xl relative transition-all duration-300 sm:max-w-2xl md:max-w-4xl md:h-[92dvh] md:max-h-[1180px] md:rounded-[2rem] md:border-[3px] ${
          debugPanelsEnabled ? 'border-violet-700/80' : 'border-slate-800'
        }`}
      >
        <header className="relative z-30 bg-white border-b border-slate-200 px-4 md:px-6 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0">
              <h1 className="[font-family:var(--font-date-numeral)] text-2xl font-semibold leading-none tracking-tight sm:text-3xl">
                <span className="text-[#2E211B]">Perhe</span>
                <span className="text-[#2F5D50]">Piiri</span>
              </h1>
              <button
                type="button"
                onClick={() => {
                  if (currentUser) {
                    setProfileSubView('main')
                    setActiveTab('profile')
                    window.setTimeout(() => {
                      const el = document.getElementById('profile-home-area')
                      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                      el?.focus()
                    }, 80)
                  } else {
                    openLocationModal()
                  }
                }}
                aria-label="Kotisijainti — avaa profiilin sijaintiasetukset"
                className="inline-flex min-h-11 items-center gap-1 px-1.5 py-1 text-xs font-semibold text-[#2F5D50] underline-offset-2 transition-colors hover:text-[#9E4B16] hover:underline"
              >
                <MapPin aria-hidden="true" size={14} strokeWidth={2} className="shrink-0" />
                <span>Kotisijainti</span>
              </button>
            </div>
          </div>
          {authStatus === 'authenticated' && currentUser ? (
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
              <div ref={accountMenuRef} className="relative min-w-0 max-w-full">
                {(() => {
                  const profileComplete = isFamilyProfileComplete(profile)
                  const profileStatusText = profileComplete
                    ? 'Profiili valmis'
                    : 'Täydennä profiili'
                  return (
                    <button
                      ref={accountMenuTriggerRef}
                      type="button"
                      aria-expanded={accountMenuOpen}
                      aria-controls="account-menu"
                      aria-label={`${currentUser.displayName} — ${profileStatusText}`}
                      title={profileStatusText}
                      onClick={() => setAccountMenuOpen((open) => !open)}
                      className={`flex min-h-11 min-w-0 max-w-full items-center gap-1.5 rounded-full border pl-1.5 pr-2.5 text-left transition-colors ${
                        profileComplete
                          ? 'border-[#2F5D50]/60 bg-[#2F5D50]/12 text-[var(--color-ink)] hover:bg-[#2F5D50]/20'
                          : 'border-[var(--color-amber)] bg-[var(--color-amber)]/15 text-[var(--color-ink)] hover:bg-[var(--color-amber)]/25'
                      }`}
                    >
                      {currentUser.avatarUrl ? (
                        <img
                          src={currentUser.avatarUrl}
                          alt=""
                          className="h-7 w-7 shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent-soft)] text-[11px] font-bold text-[var(--color-ink)]"
                        >
                          {currentUser.displayName.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <span className="max-w-28 min-w-0 truncate text-xs font-semibold text-[var(--color-ink)] sm:max-w-36">
                        {currentUser.displayName}
                      </span>
                      {profileComplete ? (
                        <CheckCircle2
                          aria-hidden="true"
                          className="h-3.5 w-3.5 shrink-0 text-[#2F5D50]"
                          strokeWidth={2}
                        />
                      ) : (
                        <AlertCircle
                          aria-hidden="true"
                          className="h-3.5 w-3.5 shrink-0 text-[var(--color-accent)]"
                          strokeWidth={2}
                        />
                      )}
                      <span aria-hidden="true" className="shrink-0 text-xs text-[var(--color-ink)]">
                        ▾
                      </span>
                    </button>
                  )
                })()}
                <div
                  id="account-menu"
                  aria-label="Käyttäjävalikko"
                  hidden={!accountMenuOpen}
                  className="absolute right-0 top-full z-50 mt-2 w-52 max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-2 shadow-lg"
                >
                  <button
                    type="button"
                    aria-label={
                      isFamilyProfileComplete(profile)
                        ? 'Profiili — täytetty'
                        : 'Profiili — vaatii täydennystä'
                    }
                    onClick={() => {
                      setAccountMenuOpen(false)
                      setActiveTab('profile')
                      setProfileSubView('main')
                      recordDemoSelection('TAB_SELECT', 'profile')
                    }}
                    className={`min-h-11 w-full rounded-xl px-3 text-left text-sm font-bold hover:bg-[var(--color-bg)] ${
                      isFamilyProfileComplete(profile) ? 'text-[#2F5D50]' : 'text-[#B45309]'
                    }`}
                  >
                    Profiili
                  </button>
                  <button
                    type="button"
                    disabled={authRedirecting}
                    onClick={() => {
                      setAccountMenuOpen(false)
                      void signOutGoogleSession()
                    }}
                    className="min-h-11 w-full rounded-xl px-3 text-left text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-bg)] disabled:opacity-60"
                  >
                    Kirjaudu ulos
                  </button>
                </div>
              </div>
              {debugPanelsEnabled && (
                <div className="hidden items-center gap-1 lg:flex">
                  <button
                    type="button"
                    onClick={() => setShowDemoMonitor((prev) => !prev)}
                    className="rounded-lg bg-zinc-900 px-2.5 py-1 text-[10px] font-mono font-bold text-amber-400 hover:bg-zinc-800"
                  >
                    {showDemoMonitor ? '◼ AG-Feed' : '◻ AG-Feed'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNerdDbFloat((prev) => !prev)}
                    className="rounded-lg bg-indigo-950 px-2.5 py-1 text-[10px] font-mono font-bold text-[var(--color-accent-soft)] hover:bg-indigo-900"
                  >
                    {showNerdDbFloat ? '◼ DB-Feed' : '◻ DB-Feed'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex min-w-0 shrink-0 items-center gap-2">
              {debugPanelsEnabled && (
                <div className="hidden items-center gap-1 lg:flex">
                  <button
                    type="button"
                    onClick={() => setShowDemoMonitor((prev) => !prev)}
                    className="rounded-lg bg-zinc-900 px-2.5 py-1 text-[10px] font-mono font-bold text-amber-400 hover:bg-zinc-800"
                  >
                    {showDemoMonitor ? '◼ AG-Feed' : '◻ AG-Feed'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNerdDbFloat((prev) => !prev)}
                    className="rounded-lg bg-indigo-950 px-2.5 py-1 text-[10px] font-mono font-bold text-[var(--color-accent-soft)] hover:bg-indigo-900"
                  >
                    {showNerdDbFloat ? '◼ DB-Feed' : '◻ DB-Feed'}
                  </button>
                </div>
              )}
              <span className="hidden rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600 md:inline">
                Vierailija
              </span>
              <button
                type="button"
                disabled={authRedirecting}
                onClick={() => void startGoogleSignIn()}
                className="rounded-full border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60"
              >
                {authRedirecting ? 'Siirrytään...' : 'Kirjaudu Googlella'}
              </button>
            </div>
          )}
        </header>
        {authErrorMessage && (
          <p
            className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-800"
            role="alert"
          >
            {authErrorMessage}
          </p>
        )}

        {latestMatch && (
          <div
            role="status"
            aria-live="assertive"
            className="absolute inset-x-3 top-16 z-50 mx-auto max-w-xl rounded-2xl border-2 border-white/30 bg-[#2F5D50] px-4 py-3 text-white shadow-xl flex flex-wrap items-center justify-between gap-2 sm:inset-x-6"
          >
            <div className="min-w-0 text-xs sm:text-sm">
              <p className="inline-flex items-center gap-1.5 font-extrabold">
                <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2} />
                Uusi perhemätsi: {latestMatch.name}!
              </p>
              <p className="opacity-95 text-xs">
                {latestMatch.area}
                {latestMatch.childrenAges ? ` • ${latestMatch.childrenAges}` : ''}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const target = latestMatch
                  markMatchesAsSeen([target.id])
                  setLatestMatch(null)
                  openHubChannel('matches', { directTargetId: target.id })
                }}
                className="min-h-10 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-[#2F5D50] hover:bg-slate-100"
              >
                Avaa chat
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = latestMatch
                  markMatchesAsSeen([target.id])
                  setLatestMatch(null)
                  setFamilySubTab('matches')
                  setActiveTab('families')
                }}
                className="min-h-10 rounded-xl border border-white/40 bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20"
              >
                Katso osumat
              </button>
              <button
                type="button"
                aria-label="Sulje osumailmoitus"
                onClick={() => setLatestMatch(null)}
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl px-2 py-1.5 text-xs font-bold text-white/90 hover:bg-white/15"
              >
                <X aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
              </button>
            </div>
          </div>
        )}

        <main id="main-content" tabIndex={-1} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          {activeTab === 'events' && (
            <section
              aria-labelledby="quick-actions-heading"
              className="mx-auto w-full max-w-[430px] px-4 pt-4 sm:max-w-2xl sm:px-6 md:max-w-4xl"
            >
              <h2
                id="quick-actions-heading"
                className="mb-2 text-sm font-bold text-[var(--color-ink)]"
              >
                Mitä etsit tänään?
              </h2>
              <div className="grid min-w-0 grid-cols-3 gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() => requestProtectedTab('families')}
                  className="flex min-w-0 min-h-[76px] flex-col items-center justify-center gap-1 rounded-2xl border border-[var(--color-border)] bg-[var(--color-accent)] px-2 py-3 text-center text-xs font-semibold text-white transition-colors hover:brightness-95 sm:min-h-[84px] sm:gap-1.5 sm:px-3"
                >
                  <Users aria-hidden="true" className="shrink-0" size={20} strokeWidth={2} />
                  <span className="min-w-0 truncate">Perheet</span>
                  <span className="min-w-0 text-[11px] font-medium leading-tight">
                    Löydä seuraa läheltä
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('tapahtumat')
                    recordDemoSelection('TAB_SELECT', 'tapahtumat')
                  }}
                  className="flex min-w-0 min-h-[76px] flex-col items-center justify-center gap-1 rounded-2xl border border-[var(--color-border)] bg-[var(--color-amber)] px-2 py-3 text-center text-xs font-semibold text-white transition-colors hover:brightness-95 sm:min-h-[84px] sm:gap-1.5 sm:px-3"
                >
                  <CalendarDays aria-hidden="true" className="shrink-0" size={20} strokeWidth={2} />
                  <span className="min-w-0 truncate">Tapahtumat</span>
                  <span className="min-w-0 text-[11px] font-medium leading-tight">
                    Löydä tekemistä
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => requestProtectedTab('conversations')}
                  className="flex min-w-0 min-h-[76px] flex-col items-center justify-center gap-1 rounded-2xl border border-[var(--color-border)] bg-gradient-to-br from-[var(--color-accent)] to-[var(--color-amber)] px-2 py-3 text-center text-xs font-semibold text-white transition-[filter] hover:brightness-95 sm:min-h-[84px] sm:gap-1.5 sm:px-3"
                >
                  <MessageSquare aria-hidden="true" className="shrink-0" size={20} strokeWidth={2} />
                  <span className="min-w-0 truncate">Yhteisö</span>
                  <span className="min-w-0 text-[11px] font-medium leading-tight">
                    Juttele ja jaa vinkkejä
                  </span>
                </button>
              </div>
            </section>
          )}
          {activeTab === 'events' &&
            currentUser &&
            isFamilyProfileComplete(profile) && (
              <FamilyHomeCarousel
                families={homeFamilyCards}
                familyApiError={familyApiError}
                pendingFamilyLikeId={pendingFamilyLikeId}
                isDiscoverable={profile.privacy.discoverable}
                isShowingMatchesFallback={isShowingMatchesFallback}
                onSwipe={(family, liked) => handleSwipe(liked, family)}
                onOpenMatchesChat={(familyId) =>
                  openHubChannel('matches', { directTargetId: familyId })
                }
                onOpenMap={openOnMap}
                onUnmatchFamily={(familyId) => handleManageMatch(familyId, 'unmatch')}
              />
            )}
          {activeTab === 'events' && (
            <EventsTabPanel
              profile={profile}
              sourceBadge={sourceBadge}
              eventFeedStatus={eventFeedStatus}
              filteredSortedEvents={filteredSortedEvents}
              baseAreaSortedEventsCount={baseAreaSortedEvents.length}
              matchedFamilies={matchedFamilies}
              joinedEventIds={eventChat.joinedEventIdSet}
              countsByEventId={eventChat.countsByEventId}
              pendingEventIds={eventChat.pendingEventIds}
              isLoadingParticipations={eventChat.isLoadingParticipations}
              participationError={eventChat.participationError}
              eventAgeFilter={eventAgeFilter}
              onEventAgeFilterChange={(nextFilter) => {
                eventAgeFilterCustomizedRef.current = true
                setEventAgeFilter(nextFilter)
              }}
              eventSearchQuery={eventSearchQuery}
              onEventSearchQueryChange={setEventSearchQuery}
              hasActiveQuickEventFilter={hasActiveQuickEventFilter}
              ignoreDefaultPresetTemp={ignoreDefaultPresetTemp}
              defaultPresetFallback={defaultPresetFallback}
              onToggleDefaultPreset={handleToggleDefaultPreset}
              onRefreshEvents={() => void loadEventsFeed(true)}
              onClearEventFilters={() => {
                eventAgeFilterCustomizedRef.current = true
                setEventAgeFilter('all')
                setEventSearchQuery('')
                setOnlyFavoriteOrganizers(false)
              }}
              onShowAllEvents={() => {
                setIgnoreDefaultPresetTemp(true)
                eventAgeFilterCustomizedRef.current = true
                setEventAgeFilter('all')
              }}
              onOpenProfileSettings={() => {
                setActiveTab('profile')
                setProfileSubView('main')
              }}
              onToggleParticipation={(eventId, eventTitle, isGoing) => {
                if (isGoing) {
                  void toggleDatabaseParticipation(eventId, eventTitle)
                  return
                }
                enrollmentFlow.requireEnrolledAction(
                  { type: 'join_event', eventId, eventTitle },
                  () => ensureEventParticipation(eventId, eventTitle),
                )
              }}
              onOpenEventChat={(eventId, eventTitle) =>
                enrollmentFlow.requireEnrolledAction(
                  { type: 'open_event_chat', eventId, eventTitle },
                  async () => {
                    await ensureEventParticipation(eventId, eventTitle)
                    openPersistedEventChat(eventId, eventTitle)
                  },
                )
              }
              onLogSelection={recordDemoSelection}
              onOpenMap={openOnMap}
              favoriteOrganizerKeys={favoriteOrganizerKeys}
              onlyFavoriteOrganizers={onlyFavoriteOrganizers}
              onToggleOnlyFavoriteOrganizers={() => setOnlyFavoriteOrganizers((prev) => !prev)}
              onSelectOrganizer={(organizer) => {
                setFavoriteOrganizerError(null)
                setSelectedOrganizer(organizer)
                recordDemoSelection('OPEN_ORGANIZER_CARD', organizer.organizerName)
              }}
            />
          )}
          {activeTab === 'tapahtumat' && (
            <div className="min-w-0">
              <PksMapView
                events={filteredSortedEvents}
                attendingIds={attendingIds}
                matchedFamilies={[]}
                homeCoords={safeHomeCoords}
                homeLabel={`${profile.area}, ${profile.homeCity}`}
                familyName={profile.familyName}
                shareEventsWithMatches={false}
                showCloseRelativesInMatches={false}
                focusCoords={mapFocusCoords}
                onResetBounds={handleResetMapBounds}
                onOpenMap={openOnMap}
                mapOnlyHeight
              />
              <EventsTabPanel
                profile={profile}
                sourceBadge={sourceBadge}
                eventFeedStatus={eventFeedStatus}
                filteredSortedEvents={filteredSortedEvents}
                baseAreaSortedEventsCount={baseAreaSortedEvents.length}
                matchedFamilies={matchedFamilies}
                joinedEventIds={eventChat.joinedEventIdSet}
                countsByEventId={eventChat.countsByEventId}
                pendingEventIds={eventChat.pendingEventIds}
                isLoadingParticipations={eventChat.isLoadingParticipations}
                participationError={eventChat.participationError}
                eventAgeFilter={eventAgeFilter}
                onEventAgeFilterChange={(nextFilter) => {
                  eventAgeFilterCustomizedRef.current = true
                  setEventAgeFilter(nextFilter)
                }}
                eventSearchQuery={eventSearchQuery}
                onEventSearchQueryChange={setEventSearchQuery}
                hasActiveQuickEventFilter={hasActiveQuickEventFilter}
                ignoreDefaultPresetTemp={ignoreDefaultPresetTemp}
                defaultPresetFallback={defaultPresetFallback}
                onToggleDefaultPreset={handleToggleDefaultPreset}
                onRefreshEvents={() => void loadEventsFeed(true)}
                onClearEventFilters={() => {
                  eventAgeFilterCustomizedRef.current = true
                  setEventAgeFilter('all')
                  setEventSearchQuery('')
                  setOnlyFavoriteOrganizers(false)
                }}
                onShowAllEvents={() => {
                  setIgnoreDefaultPresetTemp(true)
                  eventAgeFilterCustomizedRef.current = true
                  setEventAgeFilter('all')
                }}
                onOpenProfileSettings={() => {
                  setActiveTab('profile')
                  setProfileSubView('main')
                }}
                onToggleParticipation={(eventId, eventTitle, isGoing) => {
                  if (isGoing) {
                    void toggleDatabaseParticipation(eventId, eventTitle)
                    return
                  }
                  enrollmentFlow.requireEnrolledAction(
                    { type: 'join_event', eventId, eventTitle },
                    () => ensureEventParticipation(eventId, eventTitle),
                  )
                }}
                onOpenEventChat={(eventId, eventTitle) =>
                  enrollmentFlow.requireEnrolledAction(
                    { type: 'open_event_chat', eventId, eventTitle },
                    async () => {
                      await ensureEventParticipation(eventId, eventTitle)
                      openPersistedEventChat(eventId, eventTitle)
                    },
                  )
                }
                onLogSelection={recordDemoSelection}
                onOpenMap={openOnMap}
                favoriteOrganizerKeys={favoriteOrganizerKeys}
                onlyFavoriteOrganizers={onlyFavoriteOrganizers}
                onToggleOnlyFavoriteOrganizers={() => setOnlyFavoriteOrganizers((prev) => !prev)}
                onSelectOrganizer={(organizer) => {
                  setFavoriteOrganizerError(null)
                  setSelectedOrganizer(organizer)
                  recordDemoSelection('OPEN_ORGANIZER_CARD', organizer.organizerName)
                }}
                hideMapPeek
              />
            </div>
          )}
          {activeTab === 'families' && currentUser && isFamilyProfileComplete(profile) && (
            <div className="mx-auto w-full max-w-[430px] px-4 sm:max-w-2xl sm:px-6 md:max-w-4xl">
              <MapPeek
                label="Löydä"
                itemCount={visibleMapFamilies.length}
                onExpand={() => openOnMap(profile.homeCoords, 'families-map-peek')}
              >
                <PksMapView
                  events={[]}
                  attendingIds={attendingIds}
                  matchedFamilies={visibleMapFamilies}
                  homeCoords={safeHomeCoords}
                  homeLabel={`${profile.area}, ${profile.homeCity}`}
                  familyName={profile.familyName}
                  shareEventsWithMatches={false}
                  showCloseRelativesInMatches={false}
                  focusCoords={null}
                  onResetBounds={handleResetMapBounds}
                  previewOnly
                />
              </MapPeek>
            </div>
          )}
          {activeTab === 'families' && currentUser && isFamilyProfileComplete(profile) && (
            <FamiliesTabPanel
              familySubTab={familySubTab}
              filteredDeck={filteredDeck}
              matchedFamilies={matchedFamilies}
              likedPendingFamilies={likedPendingFamilies}
              hiddenFamilies={hiddenFamilies}
              profile={profile}
              familyApiError={familyApiError}
              safeEvents={safeEvents}
              attendingIds={attendingIds}
              onFamilySubTabChange={setFamilySubTab}
              onLogSelection={recordDemoSelection}
              onSwipe={(family, liked) => handleSwipe(liked, family)}
              onOpenProfileSettings={() => {
                setActiveTab('profile')
                setProfileSubView('main')
              }}
              onResetDismissed={() => {
                void (async () => {
                  try {
                    const response = await fetch('/api/match', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'reset-passed' }),
                    })
                    if (!response.ok) {
                      throw new Error(`Ohitettujen perheiden nollaus epäonnistui (HTTP ${response.status}).`)
                    }
                    setDismissedIds([])
                    await refreshFamilyProfiles()
                    setFamilyApiError(null)
                    recordDemoSelection('DISMISSED_RESET', currentUser.id)
                  } catch (error) {
                    setFamilyApiError(
                      error instanceof Error ? error.message : 'Ohitettujen perheiden nollaus epäonnistui.',
                    )
                  }
                })()
              }}
              onOpenMap={openOnMap}
              onOpenMatchesChat={(familyId) =>
                openHubChannel('matches', { directTargetId: familyId })
              }
              onUnmatchFamily={(familyId) => handleManageMatch(familyId, 'unmatch')}
              onUnhideFamily={(familyId) => handleManageMatch(familyId, 'unhide')}
              pendingFamilyLikeId={pendingFamilyLikeId}
            />
          )}
          {activeTab === 'families' &&
            (!currentUser || !isFamilyProfileComplete(profile)) &&
            protectedTabPrompt('families')}

          {activeTab === 'hub' && currentUser && isFamilyProfileComplete(profile) && (
            <CommunityHubPanel
              key={hubMountKey}
              currentUser={currentUser}
              profile={profile}
              events={baseAreaSortedEvents}
              matchedIds={matchedIds}
              allFamilies={familiesWithDistance}
              initialSection={hubInitialSection}
              initialEventId={hubEventId}
              initialDirectTargetId={hubDirectTargetId}
              chatChannels={eventChat.channels}
              participations={eventChat.participations}
              pendingParticipationEventIds={eventChat.pendingEventIds}
              participationError={eventChat.participationError}
              activeChatChannel={eventChat.activeChannel}
              chatMessages={eventChat.messages}
              currentUserEmail={eventChat.participantEmail}
              unreadChatChannelIds={unreadChatChannelIds}
              isLoadingChatMessages={eventChat.isLoadingMessages}
              isSendingChatMessage={eventChat.isSendingMessage}
              chatError={[eventChat.chatError, chatReadError].filter(Boolean).join(' ') || null}
              onActiveChatChannelChange={eventChat.setActiveChannel}
              onSendChatMessage={eventChat.sendMessage}
              onToggleParticipation={eventChat.toggleParticipation}
              onOpenMap={openOnMap}
              onOpenProfileSettings={() => {
                setProfileSubView('main')
                setActiveTab('profile')
              }}
              onToggleShareExactLocationWithFamily={(familyId) => {
                const currentIds = profile.privacy.sharedExactLocationFamilyIds ?? []
                const alreadyShared = currentIds.includes(familyId)
                const nextIds = alreadyShared
                  ? currentIds.filter((id) => id !== familyId)
                  : [...currentIds, familyId]
                const nextProfile: UserProfileState = {
                  ...profile,
                  privacy: {
                    ...profile.privacy,
                    shareExactLocationAfterMatch: nextIds.length > 0,
                    sharedExactLocationFamilyIds: nextIds,
                  },
                }
                setProfile(nextProfile)
                void saveProfileFeedback(nextProfile)
                recordDemoSelection(
                  'MATCH_LOCATION_SHARE',
                  `${familyId} -> ${alreadyShared ? 'REVOKED' : 'SHARED'}`,
                )
              }}
              onUnmatchFamily={(familyId) => handleManageMatch(familyId, 'unmatch')}
            />
          )}
          {activeTab === 'hub' &&
            (!currentUser || !isFamilyProfileComplete(profile)) &&
            protectedTabPrompt('conversations')}

          {activeTab === 'map' && (
            <PksMapView
              events={mapEventsForView}
              attendingIds={attendingIds}
              matchedFamilies={matchedFamilies}
              homeCoords={safeHomeCoords}
              homeLabel={`${profile.area}, ${profile.homeCity}`}
              familyName={profile.familyName}
              shareEventsWithMatches={profile.privacy.shareEventsWithMatches}
              showCloseRelativesInMatches={profile.privacy.showCloseRelativesInMatches}
              focusCoords={mapFocusCoords}
              onResetBounds={handleResetMapBounds}
              onOpenMap={openOnMap}
              selectedCity={ignoreDefaultPresetTemp ? PKS_ALL_CITIES : profile.filters.targetCity}
              onChangeSelectedCity={(nextCity) =>
                setProfile((prev) => ({
                  ...prev,
                  filters: { ...prev.filters, targetCity: nextCity },
                }))
              }
              showMapFeed
              defaultPresetEnabled={profile.defaultPreset.enabled}
              ignoreDefaultPresetTemp={ignoreDefaultPresetTemp}
              defaultPresetFallback={mapDefaultPresetFallback}
              onToggleDefaultPreset={handleToggleDefaultPreset}
              pendingEventIds={eventChat.pendingEventIds}
              countsByEventId={eventChat.countsByEventId}
              isLoadingParticipations={eventChat.isLoadingParticipations}
              onToggleParticipation={(eventId, eventTitle, isGoing) => {
                if (isGoing) {
                  void toggleDatabaseParticipation(eventId, eventTitle)
                  return
                }
                enrollmentFlow.requireEnrolledAction(
                  { type: 'join_event', eventId, eventTitle },
                  () => ensureEventParticipation(eventId, eventTitle),
                )
              }}
              onOpenEventChat={(eventId, eventTitle) =>
                enrollmentFlow.requireEnrolledAction(
                  { type: 'open_event_chat', eventId, eventTitle },
                  async () => {
                    await ensureEventParticipation(eventId, eventTitle)
                    openPersistedEventChat(eventId, eventTitle)
                  },
                )
              }
              onLogSelection={recordDemoSelection}
              favoriteOrganizerKeys={favoriteOrganizerKeys}
              onSelectOrganizer={(organizer) => {
                setFavoriteOrganizerError(null)
                setSelectedOrganizer(organizer)
                recordDemoSelection('OPEN_ORGANIZER_CARD', organizer.organizerName)
              }}
            />
          )}

          {activeTab === 'profile' && profileSubView === 'main' && currentUser && (
            <ProfileSettingsPanel
              currentUser={currentUser}
              profile={profile}
              onChangeProfile={setProfile}
              totalParentsCount={totalParentsCount}
              filteredDeckCount={filteredDeck.length}
              dbFeedCount={dbFeedLog.length}
              profileSavedToast={profileSavedToast}
              transientResetToast={transientResetToast}
              authRedirecting={authRedirecting}
              debugEnabled={debugPanelsEnabled}
              onOpenMembers={() => setProfileSubView('members')}
              onOpenStoreInspector={() => setProfileSubView('store_inspector')}
              onSaveProfile={() => void saveProfileFeedback()}
              onResetTransientData={resetTransientDemoData}
              onSignOut={() => void signOutGoogleSession()}
              onLogSelection={recordDemoSelection}
            />
          )}
          {activeTab === 'profile' && !currentUser && protectedTabPrompt('profile')}

          {activeTab === 'profile' && profileSubView === 'members' && currentUser && (
            <FamilyMembersPanel
              currentUser={currentUser}
              profile={profile}
              totalParentsCount={totalParentsCount}
              inviteBanner={inviteBanner}
              inviteParentName={inviteParentName}
              inviteParentEmail={inviteParentEmail}
              inviteError={inviteError}
              newChildAge={newChildAge}
              newChildGroup={newChildGroup}
              childError={childError}
              newRelativeRole={newRelativeRole}
              newRelativeNote={newRelativeNote}
              editingChildId={editingChildId}
              editChildAge={editChildAge}
              editChildGroup={editChildGroup}
              editingRelativeId={editingRelativeId}
              editRelativeRole={editRelativeRole}
              editRelativeNote={editRelativeNote}
              onChangeProfile={setProfile}
              onBack={() => {
                setEditingChildId(null)
                setEditingRelativeId(null)
                setProfileSubView('main')
              }}
              onPreviewInvite={setPreviewInviteId}
              onSimulateAcceptCoParent={simulateAcceptCoParent}
              onResendCoParentInvite={resendCoParentInvite}
              onRemoveCoParent={removeCoParent}
              onInviteParentNameChange={setInviteParentName}
              onInviteParentEmailChange={(email) => {
                setInviteParentEmail(email)
                if (inviteError) setInviteError('')
              }}
              onSendCoParentInvite={sendCoParentInvite}
              onEditChildAgeChange={setEditChildAge}
              onEditChildGroupChange={setEditChildGroup}
              onCancelEditChild={() => setEditingChildId(null)}
              onSaveEditChild={saveEditChild}
              onStartEditChild={startEditChild}
              onRemoveChild={removeChild}
              onNewChildAgeChange={(age) => {
                setNewChildAge(age)
                if (childError) setChildError('')
              }}
              onNewChildGroupChange={setNewChildGroup}
              onAddChild={addChild}
              onEditRelativeRoleChange={setEditRelativeRole}
              onEditRelativeNoteChange={setEditRelativeNote}
              onCancelEditRelative={() => setEditingRelativeId(null)}
              onSaveEditRelative={saveEditRelative}
              onStartEditRelative={startEditRelative}
              onRemoveCloseRelative={removeCloseRelative}
              onNewRelativeRoleChange={setNewRelativeRole}
              onNewRelativeNoteChange={setNewRelativeNote}
              onAddCloseRelative={addCloseRelative}
            />
          )}

          {activeTab === 'profile' && profileSubView === 'store_inspector' && currentUser && (
            <StoreInspectorPanel
              currentUser={currentUser}
              dbFeedLog={dbFeedLog}
              mongoRevision={mongoRevision}
              mongoInstanceLabel={mongoInstanceLabel}
              mongoUpdatedAt={mongoUpdatedAt}
              profile={profile}
              safeHomeCoords={safeHomeCoords}
              onBack={() => setProfileSubView('main')}
            />
          )}
        </main>

        {activePreviewInvite && (
          <div className="absolute inset-0 bg-slate-900/50 z-50 flex items-end md:items-center md:justify-center md:p-4">
            <div className="bg-white w-full md:max-w-lg rounded-t-3xl md:rounded-3xl p-4 md:p-5 space-y-3 shadow-xl">
              <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                <div>
                  <h3 className="font-bold text-sm text-slate-900">Kutsulinkin esikatselu</h3>
                  <p className="text-[11px] text-slate-500">
                    Vastaanottaja: {activePreviewInvite.name} ({activePreviewInvite.email})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewInviteId(null)}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 text-xs font-bold"
                >
                  Sulje
                </button>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-600">Perhe: {profile.familyName}</span>
                  <span className="font-mono font-bold text-[var(--color-accent)]">
                    {activePreviewInvite.inviteCode}
                  </span>
                </div>

                <p className="text-[11px] text-slate-700 bg-white p-2.5 rounded-xl border border-slate-200 break-all font-mono">
                  {buildInviteUrl(activePreviewInvite)}
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void copyInviteLink(activePreviewInvite)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 text-slate-800 text-xs font-bold hover:bg-slate-50"
                >
                  {copiedInviteId === activePreviewInvite.id
                    ? '✓ Linkki kopioitu'
                    : 'Kopioi linkki'}
                </button>
                {activePreviewInvite.status === 'pending' && (
                  <button
                    type="button"
                    onClick={() => simulateAcceptCoParent(activePreviewInvite.id)}
                    className="flex-1 py-2.5 rounded-xl bg-[var(--color-accent)] text-white text-xs font-bold hover:brightness-95"
                  >
                    Simuloi liittyminen
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <nav className="mx-auto w-full min-w-0 max-w-[430px] bg-[var(--color-surface)] border-t border-[var(--color-border)] grid grid-cols-5 sm:grid-cols-6 gap-1 px-2 py-2 shrink-0 sm:max-w-2xl md:max-w-4xl">
          {[
            { key: 'events', icon: Home, label: 'Koti', hideOnNarrowMobile: false },
            { key: 'tapahtumat', icon: CalendarDays, label: 'Tapahtumat', hideOnNarrowMobile: false },
            { key: 'families', icon: Users, label: 'Perheet', hideOnNarrowMobile: false },
            { key: 'hub', icon: MessageSquare, label: 'Yhteisö', hideOnNarrowMobile: false },
            { key: 'map', icon: MapPin, label: 'Löydä', hideOnNarrowMobile: false },
            { key: 'profile', icon: User, label: 'Profiili', hideOnNarrowMobile: true },
          ].map((tab) => {
            const active = activeTab === tab.key
            const Icon = tab.icon
            return (
              <button
                key={tab.key}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  const tabKey = tab.key as TabKey
                  if (tabKey === 'hub' && currentUser && isFamilyProfileComplete(profile)) {
                    openHubChannel('event_chat')
                    recordDemoSelection('TAB_SELECT', 'hub')
                    return
                  }
                  setActiveTab(tabKey)
                  if (tabKey === 'profile') setProfileSubView('main')
                  recordDemoSelection('TAB_SELECT', tabKey)
                }}
                className={`${tab.hideOnNarrowMobile ? 'hidden sm:flex' : 'flex'} min-w-0 w-full flex-col items-center justify-center gap-0.5 min-h-11 py-1 px-1 rounded-2xl transition-colors ${
                  active
                    ? 'text-[var(--color-accent)] font-semibold'
                    : 'text-[var(--color-ink-muted)] font-medium hover:text-[var(--color-ink)] hover:bg-[var(--color-bg)]'
                }`}
              >
                <Icon
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0"
                  strokeWidth={active ? 2.5 : 1.75}
                />
                <span className="flex w-full min-w-0 items-center justify-center gap-1 whitespace-nowrap text-center text-[11px] leading-tight sm:text-xs">
                  <span className="min-w-0 whitespace-nowrap">{tab.label}</span>
                  {tab.key === 'families' && unseenMatchIds.size > 0 && (
                    <span
                      aria-label={`${unseenMatchIds.size} uutta perhemätsiä`}
                      className="min-w-4 rounded-full border border-white bg-[var(--color-carmine)] px-1 text-[9px] leading-4 text-white"
                    >
                      {unseenMatchIds.size}
                    </span>
                  )}
                  {tab.key === 'hub' && unreadChatChannelIds.size > 0 && (
                    <span className="min-w-4 rounded-full border border-white bg-[var(--color-carmine)] px-1 text-[9px] leading-4 text-white">
                      {unreadChatChannelIds.size}
                    </span>
                  )}
                </span>
              </button>
            )
          })}
        </nav>
        {!(authStatus === 'authenticated' && currentUser) && (
          <div
            aria-label="Tietosuoja- ja saavutettavuuslinkit"
            className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-slate-200/80 bg-[var(--color-bg)] px-4 py-1 text-[11px] text-[var(--color-ink-muted)]"
          >
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('perhepiiri:open-cookie-settings'))}
              className="font-medium underline decoration-[var(--color-border)] underline-offset-2 hover:text-[var(--color-ink)]"
            >
              Evästeet
            </button>
            <span aria-hidden="true">•</span>
            <Link
              href="/tietosuoja"
              className="font-medium underline decoration-[var(--color-border)] underline-offset-2 hover:text-[var(--color-ink)]"
            >
              Tietosuojaseloste
            </Link>
            <span aria-hidden="true">•</span>
            <Link
              href="/saavutettavuus"
              className="font-medium underline decoration-[var(--color-border)] underline-offset-2 hover:text-[var(--color-ink)]"
            >
              Saavutettavuusseloste
            </Link>
          </div>
        )}
        {mapOverlaySource && (
          <ExpandedMapOverlay
            source={mapOverlaySource}
            events={filteredSortedEvents}
            families={visibleMapFamilies}
            attendingIds={attendingIds}
            homeCoords={safeHomeCoords}
            homeLabel={`${profile.area}, ${profile.homeCity}`}
            familyName={profile.familyName}
            shareEventsWithMatches={profile.privacy.shareEventsWithMatches}
            showCloseRelativesInMatches={profile.privacy.showCloseRelativesInMatches}
            onClose={closeMapOverlay}
            onResetBounds={handleResetMapBounds}
          />
        )}
        <OrganizerCardModal
          isOpen={Boolean(selectedOrganizer)}
          organizer={selectedOrganizer}
          allEvents={baseAreaSortedEvents}
          homeCoords={safeHomeCoords}
          homeAreaLabel={`${profile.area}, ${profile.homeCity}`}
          maxDistanceKm={profile.filters.maxDistanceKm}
          isAuthenticated={authStatus === 'authenticated' && Boolean(currentUser)}
          favoriteKeys={favoriteOrganizerKeys}
          pendingOrganizerKey={pendingOrganizerKey}
          serverNearbyParishes={serverNearbyParishes}
          serverAllParishes={serverAllParishes}
          favoriteError={favoriteOrganizerError}
          onClose={() => setSelectedOrganizer(null)}
          onSelectOrganizer={(nextOrg) => {
            setFavoriteOrganizerError(null)
            setSelectedOrganizer(nextOrg)
          }}
          onToggleFavorite={(params) => void handleToggleFavoriteOrganizer(params)}
          onRequireSignIn={() => {
            setSelectedOrganizer(null)
            void startGoogleSignIn()
          }}
          onOpenMap={openOnMap}
        />
      </div>

      <DebugMonitorPanels
        showDemoMonitor={debugPanelsEnabled && showDemoMonitor}
        showNerdDbFloat={debugPanelsEnabled && showNerdDbFloat}
        currentUser={currentUser}
        demoFloatPos={demoFloatPos}
        dbFloatPos={dbFloatPos}
        onDemoPosChange={setDemoFloatPos}
        onDbPosChange={setDbFloatPos}
        onCloseDemoMonitor={() => setShowDemoMonitor(false)}
        onCloseNerdDbFloat={() => setShowNerdDbFloat(false)}
        attendingIds={attendingIds}
        matchedIds={matchedIds}
        dismissedIds={dismissedIds}
        profile={profile}
        eventFeedStatus={eventFeedStatus}
        eventFeedDebug={eventFeedDebug}
        eventFeedSources={eventFeedSources}
        onRefreshEvents={() => void loadEventsFeed(true)}
        demoSelections={demoSelections}
        mongoRevision={mongoRevision}
        dbSyncStatus={dbSyncStatus}
        latestDbEntry={latestDbEntry}
        dbFeedLog={dbFeedLog}
        onOpenStoreInspector={() => {
          setActiveTab('profile')
          setProfileSubView('store_inspector')
        }}
      />
      <FamilyEnrollmentModal
        isOpen={enrollmentFlow.isEnrollmentModalOpen}
        contextTitle={enrollmentFlow.enrollmentContextTitle}
        currentUser={currentUser}
        initialProfile={profile}
        pendingIntent={enrollmentFlow.pendingIntent}
        error={enrollmentFlow.enrollmentError}
        onComplete={enrollmentFlow.completeEnrollment}
        onCancel={enrollmentFlow.cancelEnrollment}
      />
      {debugPanelsEnabled && (
        <EventChatWindow
          channels={eventChat.channels.filter((channel) => channel.id.startsWith('event:'))}
          activeChannel={
            eventChat.activeChannel?.id.startsWith('event:') ? eventChat.activeChannel : null
          }
          messages={eventChat.messages}
          currentUserEmail={eventChat.participantEmail}
          isDemoIdentity={eventChat.isDemoIdentity}
          pos={chatFloatPos}
          onPosChange={setChatFloatPos}
          isLoadingMessages={eventChat.isLoadingMessages}
          isSendingMessage={eventChat.isSendingMessage}
          error={eventChat.chatError}
          onSelectChannel={(channel) => {
            if (channel === null) {
              if (eventChat.activeChannel?.id.startsWith('event:')) {
                eventChat.setActiveChannel(null)
              }
            } else if (channel.id.startsWith('event:')) {
              eventChat.setActiveChannel(channel)
            }
          }}
          onSendMessage={eventChat.sendMessage}
          onRequestOpen={(onReady) =>
            enrollmentFlow.requireEnrolledAction(
              { type: 'switch_tab', tab: 'conversations' },
              onReady,
            )
          }
        />
      )}
      {locationModalOpen && (
        <div
          className="fixed inset-0 z-[1200] flex items-end justify-center bg-slate-950/50 p-3 sm:items-center sm:p-6"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setLocationModalOpen(false)
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="location-modal-title"
            className="max-h-[90dvh] w-full min-w-0 max-w-lg overflow-y-auto rounded-3xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-2xl sm:p-6"
          >
            <div className="mb-4 flex min-w-0 items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--color-ink-muted)]">
                  Kotisijainti
                </p>
                <h2 id="location-modal-title" className="mt-1 text-lg font-bold text-[var(--color-ink)]">
                  Valitse tai paikanna kotiseutu
                </h2>
              </div>
              <button
                type="button"
                aria-label="Sulje sijaintivalitsin"
                title="Sulje"
                onClick={() => setLocationModalOpen(false)}
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-ink)]"
              >
                <X aria-hidden="true" size={20} strokeWidth={2} />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label htmlFor="location-area" className="mb-1.5 block text-xs font-bold text-[var(--color-ink)]">
                  Alue tai kaupunginosa
                </label>
                <select
                  id="location-area"
                  value={locationDraftArea}
                  onChange={(event) => selectLocationArea(event.target.value)}
                  className="min-h-11 w-full min-w-0 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 text-sm text-[var(--color-ink)]"
                >
                  {PKS_AREA_OPTIONS.map((area) => (
                    <option key={area.value} value={area.value}>
                      {area.value}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={locateCurrentPosition}
                disabled={locationStatus === 'locating'}
                className="inline-flex min-h-11 w-full min-w-0 items-center justify-center gap-2 rounded-xl border border-[var(--color-accent)] bg-[var(--color-surface)] px-4 py-2 text-sm font-bold text-[var(--color-ink)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {locationStatus === 'locating' ? (
                  <Navigation aria-hidden="true" size={20} strokeWidth={2} />
                ) : (
                  <LocateFixed aria-hidden="true" size={20} strokeWidth={2} />
                )}
                {locationStatus === 'locating' ? 'Paikannetaan…' : 'Paikanna tarkka kotisijainti'}
              </button>

              {locationStatus === 'ready' && locationDraftCoords && (
                <p role="status" className="rounded-xl border border-[#2F5D50]/40 bg-[#2F5D50]/10 p-3 text-xs text-[var(--color-ink)]">
                  Tarkka sijainti paikannettu: {locationDraftCoords[0].toFixed(5)}, {locationDraftCoords[1].toFixed(5)}.
                  Tallennus vaatii vielä vahvistuksen.
                </p>
              )}
              {locationStatus === 'saved' && (
                <p role="status" className="rounded-xl border border-[#2F5D50]/40 bg-[#2F5D50]/10 p-3 text-xs text-[var(--color-ink)]">
                  Kotisijainti tallennettu.
                </p>
              )}
              {locationError && (
                <p role="alert" className="rounded-xl border border-[var(--color-carmine)]/40 bg-white p-3 text-xs text-[var(--color-ink)]">
                  {locationError}
                </p>
              )}

              <p className="text-[11px] leading-relaxed text-[var(--color-ink-muted)]">
                Muille perheille näytetään ennen mätsiä vain valittu karkea alue ja etäisyys.
              </p>

              <div className="flex flex-col-reverse gap-2 border-t border-[var(--color-border)] pt-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setLocationModalOpen(false)}
                  className="min-h-11 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-4 py-2 text-sm font-bold text-[var(--color-ink)]"
                >
                  Peruuta
                </button>
                <button
                  type="button"
                  onClick={saveLocationSelection}
                  className="min-h-11 rounded-xl border border-[var(--color-accent)] bg-[var(--color-accent)] px-4 py-2 text-sm font-bold text-white"
                >
                  Tallenna kotisijainti
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
