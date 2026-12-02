'use client'

import React, { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  CalendarDays,
  Check,
  Database,
  Download,
  Handshake,
  Hash,
  LocateFixed,
  Lock,
  MapPin,
  MessageSquare,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  UserMinus,
  VenetianMask,
} from 'lucide-react'
import { FamilyAiChatPanel } from './FamilyAiChatPanel'
import {
  AuthenticatedGoogleUser,
  DEFAULT_ACTIVITY_TAGS,
  FamilyEvent,
  FamilyProfile,
  UserProfileState,
} from '@/lib/perhepiiri/protoData'
import type {
  ActiveEventChatChannel,
  EventChatChannel,
  EventChatMessage,
  EventParticipationRecord,
} from './hooks/useEventChatAndParticipations'

export type HubSection =
  | 'matches'
  | 'board'
  | 'event_chat'
  | 'ai_assistant'
  | 'data_transparency'

export interface ForumReply {
  id: string
  authorId: string
  displayAuthor: string
  isAnonymousNickname: boolean
  body: string
  createdAt: string
}

export interface ForumThread {
  id: string
  roomId: string
  title: string
  authorId: string
  displayAuthor: string
  isAnonymousNickname: boolean
  body: string
  createdAt: string
  replies: ForumReply[]
}

export interface EventRoomMessage {
  id: string
  eventId: string
  authorFamilyId: string
  authorNickname: string
  authorRealName: string
  body: string
  createdAt: string
}

export interface TopicRoom {
  id: string
  name: string
  description: string
  badge: string
}

interface OwnedEventChatOption extends EventChatChannel {
  eventId: string
}

interface PersistedCommunityState {
  threads: ForumThread[]
  eventMessagesById: Record<string, EventRoomMessage[]>
  nicknameInput: string
  useNicknameInBoard: boolean
  anonLabelInput: string
}

const COMMUNITY_STORAGE_PREFIX = 'perhepiiri_community_v1_'

function formatChatTimestamp(value: string): string {
  const timestamp = new Date(value)
  return Number.isNaN(timestamp.getTime())
    ? ''
    : timestamp.toLocaleString('fi-FI', { dateStyle: 'short', timeStyle: 'short' })
}

const TOPIC_ROOMS: TopicRoom[] = [
  {
    id: 'general',
    name: '#yleinen · Lähi-hoodit',
    description: 'Pääkaupunkiseudun perheiden yhteinen huutofeedi ja arjen pikavinkit',
    badge: '#yleinen',
  },
  {
    id: 'tax-liikunta',
    name: '#liikunta · Liikunta & palloilu',
    description: 'Jumppa, palloilu, parkour, kiipeily, tanssi ja temppuradat',
    badge: '#liikunta',
  },
  {
    id: 'tax-uinti',
    name: '#uinti · Uinti & vesiliikunta',
    description: 'Uimahallit, vauvauinti, uimakoulut ja vesileikit',
    badge: '#uinti',
  },
  {
    id: 'tax-ulkoilu',
    name: '#leikkipuistot · Ulkoilu & leikkipuistot',
    description: 'Lähipuistot, puistotreffit, pihaleikit ja ulkoilutapahtumat',
    badge: '#leikkipuistot',
  },
  {
    id: 'tax-luonto',
    name: '#luonto · Luonto, retket & eläimet',
    description: 'Metsäretket, luontopolut, kotieläinpihat, ponikerhot ja nuotiopaikat',
    badge: '#luonto',
  },
  {
    id: 'tax-musiikki',
    name: '#muskari · Musiikki & muskari',
    description: 'Vauvamuskari, lauluhetket, perhekonsertit ja soitinkokeilut',
    badge: '#muskari',
  },
  {
    id: 'tax-kirjasto',
    name: '#sadut · Kirjasto, sadut & lukeminen',
    description: 'Satutuokiot, lukukoirat, lorutuokiot ja kirjastovinkit',
    badge: '#sadut',
  },
  {
    id: 'tax-teatteri',
    name: '#esitykset · Teatteri, sirkus & esitykset',
    description: 'Nukketeatteri, lastenteatteri, sirkus, elokuvat ja konsertit',
    badge: '#esitykset',
  },
  {
    id: 'tax-museot',
    name: '#museot · Museot & kulttuuri',
    description: 'Näyttelyt, museovinkit, opastukset ja kulttuurikeskukset',
    badge: '#museot',
  },
  {
    id: 'tax-askartelu',
    name: '#askartelu · Kuvataide, askartelu & kädentaidot',
    description: 'Maalaus, keramiikka, työpajat ja luovat kädentaidot',
    badge: '#askartelu',
  },
  {
    id: 'tax-pelit',
    name: '#pelit · Pelit, lautapelit & leikki',
    description: 'Lautapeli-illat, legorakentelu, pelikerhot ja leikkitreffit',
    badge: '#pelit',
  },
  {
    id: 'tax-tiede',
    name: '#koodaus · Tiede, koodaus & digitaidot',
    description: 'Robotiikka, koodauskerhot, tiedepajat ja 3D-tulostus',
    badge: '#koodaus',
  },
  {
    id: 'tax-ruoka',
    name: '#kokkailu · Ruoanlaitto & leivonta',
    description: 'Kokkikerhot, perhekokkaus, ruokapajat ja arkiruokavinkit',
    badge: '#kokkailu',
  },
  {
    id: 'tax-perhekahvilat',
    name: '#perhekahvilat · Perhekahvilat & vertaistuki',
    description: 'Perhekahvilat, avoimet perhekerhot, vertaisryhmät ja kohtaamispaikat',
    badge: '#perhekahvilat',
  },
  {
    id: 'tax-kiertotalous',
    name: '#kiertotalous · Kiertotalous & arjen apu',
    description: 'Lastenvaatekirppikset, vaihtotorit, lainaamot ja arjen apu',
    badge: '#kiertotalous',
  },
]

const INITIAL_THREADS: ForumThread[] = [
  {
    id: 'thr-1',
    roomId: 'general',
    title: 'Parhaat sateisen päivän menovinkit Espoossa ja Helsingissä?',
    authorId: 'fam-1',
    displayAuthor: 'PuistoKettu',
    isAnonymousNickname: true,
    body: 'Kirjastot ja museot toimivat aina, mutta onko vinkkejä maksuttomiin tai edullisiin paikkoihin pienten kanssa?',
    createdAt: 'Tänään 10:15',
    replies: [
      {
        id: 'rep-1',
        authorId: 'fam-2',
        displayAuthor: 'EspooRetkeilijä',
        isAnonymousNickname: true,
        body: 'Sellon kirjasto ja lähipuistojen katokset on testattu toimiviksi — varsinkin kun sattuu samanikäistä juttuseuraa.',
        createdAt: 'Tänään 10:42',
      },
    ],
  },
  {
    id: 'thr-2',
    roomId: 'tax-ulkoilu',
    title: 'Sunnuntain ulkoiluseuraa Leppävaaran suunnalta?',
    authorId: 'fam-1',
    displayAuthor: 'Mäkelän perhe',
    isAnonymousNickname: false,
    body: 'Olemme menossa ulkoilemaan aamupäivällä ja eväät mukana. Mahtuuko mukaan?',
    createdAt: 'Eilen 18:20',
    replies: [],
  },
]

const INITIAL_EVENT_ROOM_MESSAGES: Record<string, EventRoomMessage[]> = {
  'evt-1': [
    {
      id: 'emsg-1',
      eventId: 'evt-1',
      authorFamilyId: 'fam-2',
      authorNickname: 'Anonyymi perhe #2',
      authorRealName: 'Lindholmin perhe',
      body: 'Me ollaan tulossa eväiden kanssa n. klo 10:05. Näkyykö puiston portilla?',
      createdAt: '11:05',
    },
    {
      id: 'emsg-2',
      eventId: 'evt-1',
      authorFamilyId: 'fam-1',
      authorNickname: 'Anonyymi perhe #1',
      authorRealName: 'Mäkelän perhe',
      body: 'Moi! Ollaan tulossa kans, kiva nähdä!',
      createdAt: '11:12',
    },
  ],
}

function loadCommunityState(userId: string): PersistedCommunityState | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(`${COMMUNITY_STORAGE_PREFIX}${userId}`)
    if (!raw) return null
    return parseCommunityState(JSON.parse(raw))
  } catch {
    return null
  }
}

function parseCommunityState(value: unknown): PersistedCommunityState | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const parsed = value as Partial<PersistedCommunityState>
  return {
    threads:
      Array.isArray(parsed.threads) && parsed.threads.length > 0 ? parsed.threads : INITIAL_THREADS,
    eventMessagesById:
      parsed.eventMessagesById && typeof parsed.eventMessagesById === 'object'
        ? parsed.eventMessagesById
        : INITIAL_EVENT_ROOM_MESSAGES,
    nicknameInput:
      typeof parsed.nicknameInput === 'string' && parsed.nicknameInput.trim()
        ? parsed.nicknameInput
        : 'KotiKetunPerhe',
    useNicknameInBoard:
      typeof parsed.useNicknameInBoard === 'boolean' ? parsed.useNicknameInBoard : true,
    anonLabelInput:
      typeof parsed.anonLabelInput === 'string' && parsed.anonLabelInput.trim()
        ? parsed.anonLabelInput
        : 'Anonyymi osallistuja',
  }
}
interface CommunityHubPanelProps {
  currentUser: AuthenticatedGoogleUser
  profile: UserProfileState
  events: FamilyEvent[]
  matchedIds: string[]
  allFamilies: (
    FamilyProfile & {
      distanceKm: number
      matchChannelId: string
    }
  )[]
  chatChannels: EventChatChannel[]
  participations: EventParticipationRecord[]
  pendingParticipationEventIds: ReadonlySet<string>
  activeChatChannel: ActiveEventChatChannel | null
  chatMessages: EventChatMessage[]
  currentUserEmail: string
  unreadChatChannelIds: ReadonlySet<string>
  isLoadingChatMessages: boolean
  isSendingChatMessage: boolean
  chatError: string | null
  participationError: string | null
  onActiveChatChannelChange: (channel: ActiveEventChatChannel | null) => void
  onSendChatMessage: (body: string) => Promise<boolean>
  onToggleParticipation: (
    eventId: string,
    eventTitle: string,
  ) => Promise<'going' | 'removed' | false>
  onOpenMap?: (coords: [number, number], label?: string) => void
  onOpenProfileSettings?: () => void
  onToggleShareExactLocationWithFamily?: (familyId: string) => void
  onUnmatchFamily?: (familyId: string) => void
  initialSection?: HubSection
  initialEventId?: string | null
  initialDirectTargetId?: string | null
}

export function CommunityHubPanel({
  currentUser,
  profile,
  events,
  matchedIds,
  allFamilies,
  chatChannels,
  participations,
  pendingParticipationEventIds,
  activeChatChannel,
  chatMessages,
  currentUserEmail,
  unreadChatChannelIds,
  isLoadingChatMessages,
  isSendingChatMessage,
  chatError,
  participationError,
  onActiveChatChannelChange,
  onSendChatMessage,
  onToggleParticipation,
  onOpenMap,
  onOpenProfileSettings,
  onToggleShareExactLocationWithFamily,
  onUnmatchFamily,
  initialSection = 'board',
  initialEventId = null,
  initialDirectTargetId = null,
}: CommunityHubPanelProps) {
  const storageKey = `${COMMUNITY_STORAGE_PREFIX}${currentUser.id}`

  const matchedFamilies = useMemo(
    () => allFamilies.filter((f) => matchedIds.includes(f.id)),
    [allFamilies, matchedIds],
  )

  const familyChannels = useMemo(
    () => chatChannels.filter((channel) => channel.id.startsWith('family:')),
    [chatChannels],
  )
  const eventChannels = useMemo(
    () => chatChannels.filter((channel) => channel.id.startsWith('event:')),
    [chatChannels],
  )
  const ownGoingParticipations = useMemo(() => {
    const email = currentUserEmail.trim().toLowerCase()
    return participations.filter(
      (participation) =>
        participation.status === 'going' &&
        participation.participantEmail.trim().toLowerCase() === email,
    )
  }, [currentUserEmail, participations])
  const ownGoingEventIds = useMemo(
    () => new Set(ownGoingParticipations.map((participation) => participation.eventId)),
    [ownGoingParticipations],
  )
  const eventChatOptions = useMemo(() => {
    return ownGoingParticipations.map((participation): OwnedEventChatOption => {
      const channelId = `event:${participation.eventId}`
      const channel = eventChannels.find((item) => item.id === channelId)
      const currentEvent = events.find((event) => event.id === participation.eventId)
      return {
        id: channelId,
        eventId: participation.eventId,
        title: participation.eventTitle || channel?.title || 'Tapahtuma',
        lastMessage: channel?.lastMessage ?? '',
        lastSenderName: channel?.lastSenderName ?? '',
        lastSenderEmail: channel?.lastSenderEmail ?? '',
        lastMessageAt: channel?.lastMessageAt ?? '',
        messageCount: channel?.messageCount ?? 0,
        isEventActive: currentEvent !== undefined,
      }
    })
  }, [eventChannels, events, ownGoingParticipations])

  const [section, setSection] = useState<HubSection>(initialSection)
  const initialMatchedFamily = matchedFamilies.find(
    (family) =>
      family.matchChannelId === initialDirectTargetId ||
      family.id === initialDirectTargetId,
  )
  const [selectedMatchId, setSelectedMatchId] = useState<string>(
    initialMatchedFamily?.id || matchedFamilies[0]?.id || '',
  )
  const activeDirectFamily =
    matchedFamilies.find((f) => f.id === selectedMatchId) || matchedFamilies[0] || null
  const [directInput, setDirectInput] = useState('')

  // Keskustelupalsta (Yleinen + aihehuoneet)
  const [activeRoomId, setActiveRoomId] = useState<string>('general')
  const [threads, setThreads] = useState<ForumThread[]>(INITIAL_THREADS)
  const [selectedThreadId, setSelectedThreadId] = useState<string>(INITIAL_THREADS[0]?.id || '')
  const [newThreadTitle, setNewThreadTitle] = useState('')
  const [newThreadBody, setNewThreadBody] = useState('')
  const [replyInput, setReplyInput] = useState('')
  const [useNicknameInBoard, setUseNicknameInBoard] = useState(true)
  const [nicknameInput, setNicknameInput] = useState('KotiKetunPerhe')
  const [nicknameConfirmed, setNicknameConfirmed] = useState(true)
  const [nicknameMotto, setNicknameMotto] = useState<string | null>(null)
  const [generatingNickname, setGeneratingNickname] = useState(false)
  const [claimingNickname, setClaimingNickname] = useState(false)
  const [nicknameError, setNicknameError] = useState<string | null>(null)
  const nicknameAutoRequestedRef = useRef(false)

  const nicknameConfirmKey = `perhepiiri_nick_confirmed_v1_${currentUser.id}`

  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      const confirmed = window.localStorage.getItem(nicknameConfirmKey) === '1'
      setNicknameConfirmed(confirmed)
    } catch {
      setNicknameConfirmed(false)
    }
    // Load existing server-side reserved alias (shared between Hoodit and AI chat)
    void (async () => {
      try {
        const res = await fetch('/api/akocoreproto-antigravity/ai-nickname', {
          cache: 'no-store',
        })
        if (!res.ok) return
        const data = (await res.json()) as {
          ok?: boolean
          nickname?: string | null
          hasChatted?: boolean
        }
        if (data.ok && typeof data.nickname === 'string' && data.nickname.trim()) {
          setNicknameInput(data.nickname.trim())
          setAnonLabelInput(data.nickname.trim())
          if (data.hasChatted) {
            setNicknameConfirmed(true)
          }
        }
      } catch {
        // Non-blocking
      }
    })()
  }, [nicknameConfirmKey])

  const claimAliasOnServer = async (
    candidate: string,
    markChatted: boolean,
  ): Promise<{ ok: boolean; nickname?: string; error?: string }> => {
    const trimmed = candidate.trim()
    if (trimmed.length < 3) {
      const err = 'Nimimerkin tulee olla vähintään 3 merkkiä pitkä.'
      setNicknameError(err)
      return { ok: false, error: err }
    }
    setClaimingNickname(true)
    setNicknameError(null)
    try {
      const res = await fetch('/api/akocoreproto-antigravity/ai-nickname', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'claim',
          nickname: trimmed,
          markChatted,
        }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        nickname?: string
        conflict?: boolean
        error?: string
      }
      if (!res.ok || !data.ok) {
        const errMsg =
          data.error ||
          (res.status === 409
            ? 'Nimimerkki on jo toisen keskustelijan käytössä. Valitse toinen tai arvo uusi.'
            : 'Nimimerkin tallennus epäonnistui.')
        setNicknameError(errMsg)
        return { ok: false, error: errMsg }
      }
      const savedNick = (data.nickname ?? trimmed).trim()
      setNicknameInput(savedNick)
      setAnonLabelInput(savedNick)
      setNicknameError(null)
      return { ok: true, nickname: savedNick }
    } catch {
      const errMsg = 'Yhteysvirhe nimimerkin tarkistuksessa. Yritä uudelleen.'
      setNicknameError(errMsg)
      return { ok: false, error: errMsg }
    } finally {
      setClaimingNickname(false)
    }
  }

  const generateBrainrotNickname = async (previous?: string) => {
    if (generatingNickname) return
    setGeneratingNickname(true)
    setNicknameError(null)
    try {
      const res = await fetch('/api/akocoreproto-antigravity/ai-nickname', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          homeCity: profile.homeCity,
          area: profile.area,
          ageGroups: profile.children.map((c) => c.group).filter(Boolean),
          favoriteActivities: profile.defaultPreset.favoriteActivities,
          previousNickname: previous ?? nicknameInput,
        }),
      })
      if (!res.ok) return
      const data = (await res.json()) as {
        ok?: boolean
        nickname?: string
        motto?: string
      }
      if (data.ok && typeof data.nickname === 'string' && data.nickname.trim()) {
        setNicknameInput(data.nickname.trim())
        setAnonLabelInput(data.nickname.trim())
        if (typeof data.motto === 'string' && data.motto.trim()) {
          setNicknameMotto(data.motto.trim())
        }
      }
    } catch {
      // Keep current nickname on transient error
    } finally {
      setGeneratingNickname(false)
    }
  }

  const confirmCommunityNickname = async () => {
    const trimmed = nicknameInput.trim() || 'Bambino Rattaatoni'
    const claimed = await claimAliasOnServer(trimmed, false)
    if (!claimed.ok) return
    setNicknameConfirmed(true)
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(nicknameConfirmKey, '1')
      } catch {
        // Ignore storage errors
      }
    }
  }

  // Tapahtuman "Menossa"-chat (oletuksena anonyymi, paitsi jos mätsätty)
  const [selectedEventId, setSelectedEventId] = useState<string>(
    initialEventId || ownGoingParticipations[0]?.eventId || '',
  )
  const [showingEventThread, setShowingEventThread] = useState(false)
  const [eventMessagesById, setEventMessagesById] = useState<Record<string, EventRoomMessage[]>>(
    INITIAL_EVENT_ROOM_MESSAGES,
  )
  const [eventChatInput, setEventChatInput] = useState('')
  const [anonLabelInput, setAnonLabelInput] = useState('Anonyymi osallistuja')
  const [communityHydrated, setCommunityHydrated] = useState(false)

  useEffect(() => {
    if (!communityHydrated || nicknameConfirmed || nicknameAutoRequestedRef.current) return
    if (section !== 'board' && section !== 'event_chat' && section !== 'ai_assistant') return
    nicknameAutoRequestedRef.current = true
    void generateBrainrotNickname()
  }, [communityHydrated, nicknameConfirmed, section])
  const [communitySyncError, setCommunitySyncError] = useState<string | null>(null)
  const [resetCommunityToast, setResetCommunityToast] = useState(false)

  const initializedChatSectionRef = useRef(false)

  useEffect(() => {
    const channelId = activeChatChannel?.id
    if (channelId?.startsWith('family:')) {
      const family = matchedFamilies.find((item) => item.matchChannelId === channelId)
      setSelectedMatchId(family?.id ?? '')
    } else if (channelId?.startsWith('event:')) {
      setSelectedEventId(channelId.slice('event:'.length))
    }
  }, [activeChatChannel?.id, matchedFamilies])

  useEffect(() => {
    const channelId = activeChatChannel?.id
    const eventId = channelId?.startsWith('event:') ? channelId.slice('event:'.length) : ''
    setShowingEventThread(
      section === 'event_chat' && !!eventId && ownGoingEventIds.has(eventId),
    )
  }, [activeChatChannel?.id, ownGoingEventIds, section])

  useEffect(() => {
    if (initializedChatSectionRef.current) return
    initializedChatSectionRef.current = true
    if (section === 'matches' && activeDirectFamily) {
      onActiveChatChannelChange({
        id: activeDirectFamily.matchChannelId,
        title: activeDirectFamily.name,
      })
    } else if (section === 'event_chat' && selectedEventId) {
      const eventOption = eventChatOptions.find(
        (channel) => channel.id === `event:${selectedEventId}`,
      )
      if (eventOption) {
        onActiveChatChannelChange({ id: eventOption.id, title: eventOption.title })
      }
    }
  }, [
    section,
    activeDirectFamily,
    selectedEventId,
    eventChatOptions,
    onActiveChatChannelChange,
  ])

  useEffect(() => {
    let cancelled = false
    const applyState = (saved: PersistedCommunityState) => {
      setThreads(saved.threads)
      setEventMessagesById(saved.eventMessagesById)
      setNicknameInput(saved.nicknameInput)
      setUseNicknameInBoard(saved.useNicknameInBoard)
      setAnonLabelInput(saved.anonLabelInput)
      const firstInDefaultRoom = saved.threads.find((thread) => thread.roomId === 'general')
      if (firstInDefaultRoom) setSelectedThreadId(firstInDefaultRoom.id)
    }

    const hydrate = async () => {
      try {
        const response = await fetch('/api/community-state', { cache: 'no-store' })
        if (!response.ok) {
          throw new Error(`Yhteisötilan haku epäonnistui (HTTP ${response.status}).`)
        }
        const data: unknown = await response.json()
        const saved =
          data && typeof data === 'object' && 'state' in data
            ? parseCommunityState(data.state)
            : null
        if (cancelled) return

        if (saved) {
          applyState(saved)
        } else {
          const legacy = loadCommunityState(currentUser.id)
          if (legacy) {
            applyState(legacy)
            const migration = await fetch('/api/community-state', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ state: legacy }),
            })
            if (!migration.ok) {
              throw new Error(`Vanhan yhteisötilan siirto epäonnistui (HTTP ${migration.status}).`)
            }
            window.localStorage.removeItem(storageKey)
          }
        }
        setCommunitySyncError(null)
        setCommunityHydrated(true)
      } catch (error) {
        if (!cancelled) {
          setCommunitySyncError(
            error instanceof Error ? error.message : 'Yhteisötilan haku epäonnistui.',
          )
        }
      }
    }

    setCommunityHydrated(false)
    void hydrate()
    return () => {
      cancelled = true
    }
  }, [currentUser.id])

  useEffect(() => {
    if (!communityHydrated) return
    const payload: PersistedCommunityState = {
      threads,
      eventMessagesById,
      nicknameInput,
      useNicknameInBoard,
      anonLabelInput,
    }
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/community-state', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state: payload }),
        })
        if (!response.ok) {
          throw new Error(`Yhteisötilan tallennus epäonnistui (HTTP ${response.status}).`)
        }
        setCommunitySyncError(null)
      } catch (error) {
        setCommunitySyncError(
          error instanceof Error ? error.message : 'Yhteisötilan tallennus epäonnistui.',
        )
      }
    }, 500)
    return () => window.clearTimeout(timer)
  }, [
    communityHydrated,
    storageKey,
    threads,
    eventMessagesById,
    nicknameInput,
    useNicknameInBoard,
    anonLabelInput,
  ])

  const resetCommunityState = () => {
    setThreads(INITIAL_THREADS)
    setSelectedThreadId(INITIAL_THREADS[0]?.id || '')
    setEventMessagesById(INITIAL_EVENT_ROOM_MESSAGES)
    setNicknameInput('KotiKetunPerhe')
    setUseNicknameInBoard(true)
    setAnonLabelInput('Anonyymi osallistuja')
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(storageKey)
      } catch (error) {
        setCommunitySyncError(
          error instanceof Error ? error.message : 'Vanhaa paikallista tilaa ei voitu poistaa.',
        )
      }
    }
    setResetCommunityToast(true)
    setTimeout(() => setResetCommunityToast(false), 2500)
  }

  const roomThreads = useMemo(
    () => threads.filter((t) => t.roomId === activeRoomId),
    [threads, activeRoomId],
  )

  const activeThread =
    roomThreads.find((t) => t.id === selectedThreadId) || roomThreads[0] || null

  const activeEvent = events.find((event) => event.id === selectedEventId) || null

  const totalEventChatMessagesCount = useMemo(
    () => eventChatOptions.reduce((total, channel) => total + channel.messageCount, 0),
    [eventChatOptions],
  )

  const setHubSection = (nextSection: HubSection) => {
    setSection(nextSection)
    if (nextSection === 'matches' && activeDirectFamily) {
      onActiveChatChannelChange({
        id: activeDirectFamily.matchChannelId,
        title: activeDirectFamily.name,
      })
    } else if (nextSection === 'event_chat' && selectedEventId) {
      const eventOption = eventChatOptions.find(
        (channel) => channel.eventId === selectedEventId,
      )
      if (eventOption) {
        onActiveChatChannelChange({ id: eventOption.id, title: eventOption.title })
      }
      setShowingEventThread(false)
    }
  }

  const selectedFamilyChannelId = activeDirectFamily
    ? activeDirectFamily.matchChannelId
    : null
  const selectedFamilyChatMessages =
    selectedFamilyChannelId && activeChatChannel?.id === selectedFamilyChannelId
      ? chatMessages
      : []
  const selectedEventChatOption = eventChatOptions.find(
    (channel) => channel.id === activeChatChannel?.id,
  )
  const selectedEventParticipation = selectedEventChatOption
    ? ownGoingParticipations.find(
        (participation) => participation.eventId === selectedEventChatOption.eventId,
      )
    : undefined

  const handleFamilyChatSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (
      !activeDirectFamily ||
      activeChatChannel?.id !== activeDirectFamily.matchChannelId ||
      !directInput.trim()
    ) {
      return
    }
    const body = directInput.trim()
    onActiveChatChannelChange({
      id: activeDirectFamily.matchChannelId,
      title: activeDirectFamily.name,
    })
    if (await onSendChatMessage(body)) setDirectInput('')
  }

  const handleEventChatSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (
      !activeChatChannel?.id.startsWith('event:') ||
      activeChatChannel.id !== selectedEventChatOption?.id ||
      !eventChatInput.trim()
    ) {
      return
    }
    const activeOption = eventChatOptions.find(
      (channel) => channel.id === activeChatChannel.id,
    )
    if (!activeOption || !activeOption.isEventActive) return
    const body = eventChatInput.trim()
    if (await onSendChatMessage(body)) setEventChatInput('')
  }

  const getBoardAuthorLabel = () => {
    if (!useNicknameInBoard) {
      return profile.familyName || currentUser.displayName
    }
    return nicknameInput.trim() || 'Nimimerkki'
  }

  const handleCreateThread = async () => {
    const title = newThreadTitle.trim()
    const body = newThreadBody.trim()
    if (!title || !body) return

    let authorLabel = getBoardAuthorLabel()
    if (useNicknameInBoard) {
      const claimed = await claimAliasOnServer(nicknameInput, true)
      if (!claimed.ok) return
      authorLabel = claimed.nickname ?? authorLabel
    }

    const newThread: ForumThread = {
      id: `thr-${Date.now()}`,
      roomId: activeRoomId,
      title,
      authorId: currentUser.id,
      displayAuthor: authorLabel,
      isAnonymousNickname: useNicknameInBoard,
      body,
      createdAt: 'Juuri nyt',
      replies: [],
    }
    setThreads((prev) => [newThread, ...prev])
    setSelectedThreadId(newThread.id)
    setNewThreadTitle('')
    setNewThreadBody('')
  }

  const handleAddReply = async () => {
    const body = replyInput.trim()
    if (!body || !activeThread) return

    let authorLabel = getBoardAuthorLabel()
    if (useNicknameInBoard) {
      const claimed = await claimAliasOnServer(nicknameInput, true)
      if (!claimed.ok) return
      authorLabel = claimed.nickname ?? authorLabel
    }

    const reply: ForumReply = {
      id: `rep-${Date.now()}`,
      authorId: currentUser.id,
      displayAuthor: authorLabel,
      isAnonymousNickname: useNicknameInBoard,
      body,
      createdAt: 'Juuri nyt',
    }

    setThreads((prev) =>
      prev.map((t) =>
        t.id === activeThread.id ? { ...t, replies: [...t.replies, reply] } : t,
      ),
    )
    setReplyInput('')
  }

  return (
    <div className="min-w-0 p-4 md:p-6 space-y-4 pb-8">
      {communitySyncError && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          Yhteisötilan tietokantatallennus epäonnistui: {communitySyncError}
        </p>
      )}
      {/* Ylänavigaatio: 1) Tapahtumachat, 2) Mätsien chat, 3) Hoodit (Jodel-tyyliset kanavat), 4) Tralalero Taapero */}
      <div className="bg-white rounded-3xl p-2 border border-[var(--color-border)] grid grid-cols-2 md:grid-cols-4 gap-1.5 text-xs font-bold">
        <button
          type="button"
          onClick={() => setHubSection('event_chat')}
          className={`min-h-11 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl transition-colors ${
            section === 'event_chat'
              ? 'bg-[var(--color-accent)] text-white'
              : 'bg-[var(--color-bg)] text-[var(--color-ink)] hover:bg-[var(--color-accent-soft)]'
          }`}
        >
          <CalendarDays aria-hidden="true" size={15} strokeWidth={2} className="shrink-0" />
          <span>Tapahtumachat ({totalEventChatMessagesCount})</span>
        </button>
        <button
          type="button"
          onClick={() => setHubSection('matches')}
          className={`min-h-11 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl transition-colors ${
            section === 'matches'
              ? 'bg-[var(--color-accent)] text-white'
              : 'bg-[var(--color-bg)] text-[var(--color-ink)] hover:bg-[var(--color-accent-soft)]'
          }`}
        >
          <Handshake aria-hidden="true" size={15} strokeWidth={2} className="shrink-0" />
          <span>Mätsien chat ({matchedFamilies.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setHubSection('board')}
          className={`min-h-11 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl transition-colors ${
            section === 'board'
              ? 'bg-[var(--color-accent)] text-white'
              : 'bg-[var(--color-bg)] text-[var(--color-ink)] hover:bg-[var(--color-accent-soft)]'
          }`}
        >
          <Hash aria-hidden="true" size={15} strokeWidth={2} className="shrink-0" />
          <span>Hoodit ({threads.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setHubSection('ai_assistant')}
          className={`min-h-11 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl transition-colors ${
            section === 'ai_assistant'
              ? 'bg-[var(--color-accent)] text-white'
              : 'bg-[var(--color-bg)] text-[var(--color-ink)] hover:bg-[var(--color-accent-soft)]'
          }`}
        >
          <Sparkles aria-hidden="true" size={15} strokeWidth={2} className="shrink-0" />
          <span>Tralalero Taapero</span>
        </button>
      </div>

      {/* Ensimmäisen keskustelukerran yhteinen anonyymi Italian Brainrot × La Famiglia -nimimerkki (Hoodit + AI-chat) */}
      {!nicknameConfirmed &&
        (section === 'board' || section === 'event_chat' || section === 'ai_assistant') && (
        <section
          aria-labelledby="first-chat-nickname-heading"
          className="rounded-3xl border border-[#2F5D50]/45 bg-[#E7F1EF]/75 p-4 space-y-2.5 text-xs text-[var(--color-ink)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#2F5D50] px-2.5 py-0.5 text-[10px] font-bold uppercase text-white">
                <Sparkles aria-hidden="true" size={11} strokeWidth={2} />
                La Famiglia · Yhteinen anonyymi nimimerkki (Gemini)
              </span>
              <h2 id="first-chat-nickname-heading" className="text-sm font-extrabold text-[#1A3C34] pt-0.5">
                Valitse tai muokkaa ensimmäisen keskustelukerran nimimerkkisi
              </h2>
            </div>
            <button
              type="button"
              disabled={generatingNickname}
              onClick={() => void generateBrainrotNickname(nicknameInput)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#2F5D50]/40 bg-white px-3 py-1.5 text-xs font-bold text-[#1A3C34] transition hover:bg-[var(--color-bg)] disabled:opacity-60"
            >
              <RefreshCw
                aria-hidden="true"
                size={13}
                strokeWidth={2}
                className={generatingNickname ? 'animate-spin' : ''}
              />
              {generatingNickname ? 'Arvotaan...' : 'Arvo uusi (Gemini)'}
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-[#1A3C34]/90">
            Sama uniikki <strong>Italian Brainrot × La Famiglia</strong> -nimimerkki toimii sekä{' '}
            <strong>Hoodit</strong>-keskustelupalstalla että <strong>Tralalero Taapero AI</strong>{' '}
            -chatissa. Järjestelmä varmistaa, ettei sama nimimerkki ole jo toisen keskustelijan käytössä.
          </p>
          {nicknameMotto && (
            <p className="rounded-xl bg-white/80 px-3 py-1.5 text-[11px] italic text-[#2E211B]">
              “{nicknameMotto}”
            </p>
          )}
          {nicknameError && (
            <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-900">
              {nicknameError}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <input
              value={nicknameInput}
              onChange={(e) => {
                setNicknameInput(e.target.value)
                setAnonLabelInput(e.target.value)
                setNicknameError(null)
              }}
              maxLength={32}
              aria-label="Anonyymi yhteisönimimerkki"
              placeholder="Esim. Nonno Rattaatoni"
              className="min-h-10 flex-1 min-w-[180px] rounded-xl border border-[#2F5D50]/40 bg-white px-3 py-1.5 text-xs font-bold text-[var(--color-ink)]"
            />
            <button
              type="button"
              disabled={claimingNickname}
              onClick={() => void confirmCommunityNickname()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#2F5D50] px-4 py-1.5 text-xs font-bold text-white transition hover:brightness-110 disabled:opacity-60"
            >
              <Check aria-hidden="true" size={14} strokeWidth={2} />
              {claimingNickname ? 'Tarkistetaan...' : 'Käytä tätä nimimerkkiä'}
            </button>
          </div>
        </section>
      )}

      {section === 'ai_assistant' && (
        <FamilyAiChatPanel
          profile={profile}
          nearbyEvents={events}
          anonymousAlias={nicknameInput}
          onAnonymousMessageSent={() => void claimAliasOnServer(nicknameInput, true)}
        />
      )}

      {/* Yksityisviestit vain mätsänneiden perheiden kesken */}
      {section === 'matches' && (
        <div className="grid min-w-0 grid-cols-1 md:grid-cols-3 gap-4 items-start">
          <div className="bg-white rounded-3xl p-3 border border-[var(--color-border)] space-y-2">
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wide px-1">
              Mätsänneet perheet
            </h2>
            {matchedFamilies.length === 0 ? (
              <p className="text-xs text-slate-500 p-2">
                Ei vielä mätsättyjä perheitä. Verkostoidu Perheet-välilehdellä avataksesi
                suoran chatin.
              </p>
            ) : (
              matchedFamilies.map((fam) => {
                const active = activeChatChannel?.id === fam.matchChannelId
                const channelId = fam.matchChannelId
                const channel = familyChannels.find((item) => item.id === channelId)
                return (
                  <button
                    key={fam.id}
                    type="button"
                    onClick={() => {
                      setSelectedMatchId(fam.id)
                      onActiveChatChannelChange({ id: channelId, title: fam.name })
                    }}
                    className={`w-full text-left p-2.5 rounded-xl border text-xs transition-colors ${
                      active
                        ? 'bg-[var(--color-accent-soft)] border-[#2F5D50] text-[var(--color-ink)] font-bold'
                        : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate">{fam.name}</span>
                      {unreadChatChannelIds.has(channelId) && (
                        <span className="shrink-0 rounded-full border border-white bg-[var(--color-carmine)] px-1.5 py-0.5 text-[9px] text-white">
                          Uusi
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 font-normal">
                      {fam.area} • {fam.distanceKm} km
                      {channel ? ` • ${channel.messageCount} viestiä` : ''}
                    </div>
                    {channel?.lastMessage && (
                      <div className="mt-1 truncate text-[10px] font-normal text-slate-600">
                        {channel.lastSenderName}: {channel.lastMessage}
                      </div>
                    )}
                  </button>
                )
              })
            )}
          </div>

          <div className="min-w-0 md:col-span-2 bg-white rounded-3xl p-4 border border-[var(--color-border)] space-y-3">
            {activeDirectFamily ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#2F5D50] text-white">
                      <Handshake aria-hidden="true" size={12} strokeWidth={2} />
                      Kahdenkeskinen osumachat
                    </span>
                    <h3 className="text-sm font-extrabold text-slate-900 mt-1">
                      {activeDirectFamily.name}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {activeDirectFamily.area} • Lapset: {activeDirectFamily.childrenAges}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {onOpenMap && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenMap(
                            activeDirectFamily.sharedExactCoords ?? activeDirectFamily.coords,
                            activeDirectFamily.sharedExactCoords
                              ? `match-exact:${activeDirectFamily.id}`
                              : `match-area:${activeDirectFamily.id}`,
                          )
                        }
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          activeDirectFamily.sharedExactCoords
                            ? 'border-[#2F5D50]/65 bg-[var(--color-accent-soft)] text-[var(--color-on-accent-soft)] hover:brightness-95'
                            : 'border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-ink)] hover:bg-[var(--color-surface)]'
                        }`}
                      >
                        <MapPin aria-hidden="true" size={13} strokeWidth={2} />
                        {activeDirectFamily.sharedExactCoords
                          ? 'Tarkka sijainti Löydässä'
                          : `Alue Löydässä (${activeDirectFamily.area})`}
                      </button>
                    )}

                    {onToggleShareExactLocationWithFamily &&
                      (profile.exactLocation ? (
                        (() => {
                          const sharedWithMatch = (
                            profile.privacy.sharedExactLocationFamilyIds ?? []
                          ).includes(activeDirectFamily.id)
                          return (
                            <button
                              type="button"
                              aria-pressed={sharedWithMatch}
                              onClick={() =>
                                onToggleShareExactLocationWithFamily(activeDirectFamily.id)
                              }
                              title={
                                sharedWithMatch
                                  ? 'Klikkaa peruaksesi tarkan kotisijainnin jaon tältä perheeltä'
                                  : 'Jaa tarkka kotikoordinaatti vain tälle perheelle'
                              }
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                sharedWithMatch
                                  ? 'border-[#2F5D50] bg-[#2F5D50] text-white hover:brightness-95'
                                  : 'border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-ink)] hover:bg-[var(--color-surface)]'
                              }`}
                            >
                              {sharedWithMatch ? (
                                <ShieldCheck aria-hidden="true" size={13} strokeWidth={2} />
                              ) : (
                                <LocateFixed aria-hidden="true" size={13} strokeWidth={2} />
                              )}
                              <span>
                                {sharedWithMatch
                                  ? 'Tarkka sijainti jaettu tälle perheelle'
                                  : 'Jaa tarkka kotisijainti'}
                              </span>
                            </button>
                          )
                        })()
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)]/70 bg-[var(--color-bg)] px-2.5 py-1 text-[11px] text-[var(--color-ink-muted)]">
                          <LocateFixed aria-hidden="true" size={13} strokeWidth={2} />
                          Paikanna koti Profiilissa jakaaksesi sijainnin
                        </span>
                      ))}

                    {onUnmatchFamily && (
                      <button
                        type="button"
                        onClick={() => onUnmatchFamily(activeDirectFamily.id)}
                        title="Peru keskinäinen perhemätsi"
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink-muted)] transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800"
                      >
                        <UserMinus aria-hidden="true" size={13} strokeWidth={2} />
                        Peru osuma
                      </button>
                    )}
                  </div>
                </div>

                {chatError && (
                  <p role="alert" className="rounded-lg bg-rose-50 p-2 text-xs text-rose-800">
                    {chatError}
                  </p>
                )}
                <div className="h-48 overflow-y-auto bg-slate-50 rounded-xl p-3 space-y-2 text-xs">
                  {activeChatChannel?.id !== selectedFamilyChannelId ? (
                    <p className="text-slate-400 text-center pt-14">
                      Valitse perhe avataksesi sen erillisen mätsiketjun.
                    </p>
                  ) : isLoadingChatMessages && selectedFamilyChatMessages.length === 0 ? (
                    <p className="text-slate-400 text-center pt-14">Ladataan viestejä...</p>
                  ) : selectedFamilyChatMessages.length === 0 ? (
                    <p className="text-slate-400 text-center pt-14">
                      Lähetä ensimmäinen viesti perheelle {activeDirectFamily.name}.
                    </p>
                  ) : (
                    selectedFamilyChatMessages.map((message) => (
                      <div
                        key={message.id}
                        className={`max-w-[88%] rounded-2xl px-3 py-2 ${
                          message.senderEmail.trim().toLowerCase() ===
                          currentUserEmail.trim().toLowerCase()
                            ? 'ml-auto rounded-br-none bg-[var(--color-accent)] text-white'
                            : 'rounded-bl-none bg-white text-slate-900'
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between gap-2 text-[9px] opacity-75">
                          <span>{message.senderName}</span>
                          <time dateTime={message.createdAt}>
                            {formatChatTimestamp(message.createdAt)}
                          </time>
                        </div>
                        <p className="whitespace-pre-wrap break-words">{message.body}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={(event) => void handleFamilyChatSubmit(event)} className="flex gap-2">
                  <input
                    value={directInput}
                    onChange={(e) => setDirectInput(e.target.value)}
                    disabled={activeChatChannel?.id !== selectedFamilyChannelId}
                    maxLength={2000}
                    placeholder="Kirjoita yksityisviesti mätsille..."
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={
                      !directInput.trim() ||
                      isSendingChatMessage ||
                      activeChatChannel?.id !== selectedFamilyChannelId
                    }
                    className="min-h-11 px-4 py-2 rounded-xl bg-[var(--color-accent)] text-white text-xs font-bold hover:brightness-95 disabled:opacity-50"
                  >
                    {isSendingChatMessage ? '...' : 'Lähetä'}
                  </button>
                </form>
              </>
            ) : (
              <p className="text-xs text-slate-500 py-8 text-center">
                Valitse mätsännyt perhe vasemmalta.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Hoodit — Jodel-tyyliset lähikanavat 14 kanonisen teeman mukaan */}
      {section === 'board' && (
        <div className="space-y-4">
          <div className="bg-white rounded-3xl p-3.5 border border-[var(--color-border)] flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[var(--color-accent-soft)] text-[var(--color-ink)]">
                  <Hash aria-hidden="true" size={12} strokeWidth={2} />
                  Hoodit &amp; lähikanavat
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#2F5D50] text-white border border-[#2F5D50]">
                  <Check aria-hidden="true" size={11} strokeWidth={2} />
                  14 kanonista teemakanavaa
                </span>
              </div>
              <p className="text-slate-600 pt-1">
                Heitä huuto nimellä tai <strong>anonyymillä nickillä</strong> — ei turhaa pönötystä, vain lähialueen meiningit.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useNicknameInBoard}
                  onChange={(e) => setUseNicknameInBoard(e.target.checked)}
                  className="accent-[var(--color-accent)] w-4 h-4"
                />
                <span>Huutele nickillä</span>
              </label>
              {useNicknameInBoard && (
                <div className="flex items-center gap-1.5">
                  <input
                    value={nicknameInput}
                    onChange={(e) => setNicknameInput(e.target.value)}
                    placeholder="Nick (esim. Nonno Rattaatoni)"
                    className="w-40 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                  <button
                    type="button"
                    disabled={generatingNickname}
                    onClick={() => void generateBrainrotNickname(nicknameInput)}
                    title="Arvo uusi Italian Brainrot × La Famiglia -nimimerkki Geminillä"
                    aria-label="Arvo uusi nimimerkki Geminillä"
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-2 py-1 text-[11px] font-semibold text-[var(--color-ink)] hover:bg-[var(--color-accent-soft)] disabled:opacity-60"
                  >
                    <RefreshCw
                      aria-hidden="true"
                      size={12}
                      strokeWidth={2}
                      className={generatingNickname ? 'animate-spin' : ''}
                    />
                    <span>Arvo</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Huutokanavat">
            {TOPIC_ROOMS.map((room) => {
              const active = room.id === activeRoomId
              const count = threads.filter((t) => t.roomId === room.id).length
              return (
                <button
                  key={room.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setActiveRoomId(room.id)
                    const firstInRoom = threads.find((t) => t.roomId === room.id)
                    setSelectedThreadId(firstInRoom?.id || '')
                  }}
                  className={`min-h-10 px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                    active
                      ? 'bg-[var(--color-accent)] text-white'
                      : 'bg-[var(--color-bg)] text-[var(--color-ink)] border border-[var(--color-border)] hover:bg-[var(--color-accent-soft)]'
                  }`}
                >
                  {room.name} ({count})
                </button>
              )
            })}
          </div>

          <div className="grid min-w-0 grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <div className="space-y-3">
              <div className="bg-white rounded-3xl p-4 border border-[var(--color-border)] space-y-2">
                <h3 className="text-xs font-bold text-slate-800 uppercase">
                  Heitä uusi huuto kanavalle: {TOPIC_ROOMS.find((r) => r.id === activeRoomId)?.name}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {TOPIC_ROOMS.find((r) => r.id === activeRoomId)?.description}
                </p>
                <input
                  value={newThreadTitle}
                  onChange={(e) => setNewThreadTitle(e.target.value)}
                  placeholder="Aloituksen otsikko (esim. Kuka tänään puistoon?)..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
                <textarea
                  rows={2}
                  value={newThreadBody}
                  onChange={(e) => setNewThreadBody(e.target.value)}
                  placeholder="Spillaa kahvit tai heitä vinkki lähialueelle..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
                <button
                  type="button"
                  onClick={handleCreateThread}
                  className="min-h-11 px-4 py-2 rounded-xl bg-[var(--color-accent)] text-white text-xs font-bold hover:brightness-95"
                >
                  + Heitä huuto ({getBoardAuthorLabel()})
                </button>
              </div>

              <div className="space-y-2">
                {roomThreads.length === 0 ? (
                  <div className="bg-white rounded-3xl p-5 border border-[var(--color-border)] text-xs text-slate-500 text-center">
                    Tällä kanavalla on vielä hiljaista — ole eka ja heitä huuto ilmoille!
                  </div>
                ) : (
                  roomThreads.map((thr) => {
                    const selected = activeThread?.id === thr.id
                    return (
                      <button
                        key={thr.id}
                        type="button"
                        onClick={() => setSelectedThreadId(thr.id)}
                        className={`min-h-11 w-full text-left p-3.5 rounded-2xl border transition-colors ${
                          selected
                            ? 'bg-[var(--color-accent-soft)] border-[#2F5D50]'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            {thr.isAnonymousNickname ? (
                              <VenetianMask aria-hidden="true" size={13} strokeWidth={2} />
                            ) : (
                              <User aria-hidden="true" size={13} strokeWidth={2} />
                            )}
                            <strong>{thr.displayAuthor}</strong>
                          </span>
                          <span>{thr.replies.length} kommenttia</span>
                        </div>
                        <p className="text-sm font-bold text-slate-900 mt-1">{thr.title}</p>
                        <p className="text-xs text-slate-600 line-clamp-2 mt-0.5">{thr.body}</p>
                      </button>
                    )
                  })
                )}
              </div>
            </div>

            <div className="bg-white rounded-3xl p-4 border border-[var(--color-border)] space-y-3">
              {activeThread ? (
                <>
                  <div className="border-b border-slate-100 pb-2.5 space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        {activeThread.isAnonymousNickname ? (
                          <VenetianMask aria-hidden="true" size={13} strokeWidth={2} />
                        ) : (
                          <User aria-hidden="true" size={13} strokeWidth={2} />
                        )}
                        {activeThread.isAnonymousNickname ? 'Nick' : 'Oma nimi'}:{' '}
                        <strong>{activeThread.displayAuthor}</strong>
                      </span>
                      <span>{activeThread.createdAt}</span>
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900">{activeThread.title}</h3>
                    <p className="text-xs text-slate-700 leading-relaxed">{activeThread.body}</p>
                  </div>

                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {activeThread.replies.map((rep) => (
                      <div
                        key={rep.id}
                        className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1"
                      >
                        <div className="flex justify-between text-[10px] text-slate-500">
                          <strong className="inline-flex items-center gap-1">
                            {rep.isAnonymousNickname ? (
                              <VenetianMask aria-hidden="true" size={12} strokeWidth={2} />
                            ) : (
                              <User aria-hidden="true" size={12} strokeWidth={2} />
                            )}
                            {rep.displayAuthor}
                          </strong>
                          <span>{rep.createdAt}</span>
                        </div>
                        <p className="text-slate-700">{rep.body}</p>
                      </div>
                    ))}
                  </div>

                  <div className="flex gap-2 pt-1">
                    <input
                      value={replyInput}
                      onChange={(e) => setReplyInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddReply()}
                      placeholder={`Huikkaa takaisin (${getBoardAuthorLabel()})...`}
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddReply}
                      className="min-h-11 px-3.5 py-2 rounded-xl bg-[var(--color-accent)] text-white text-xs font-bold hover:brightness-95"
                    >
                      Huikkaa
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-500 py-8 text-center">
                  Valitse huuto vasemmalta nähdäksesi kommentit.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tapahtumachat käyttää vain event:-kanavia. */}
      {section === 'event_chat' && (
        <div className="bg-white rounded-3xl p-4 border border-[var(--color-border)] space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                  🗓️ Tapahtumakeskustelut
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#2F5D50] text-white border border-[#2F5D50]">
                  {eventChatOptions.length} omaa “Menossa”-tapahtumaa
                </span>
              </div>
              <h2 className="text-sm font-extrabold text-slate-900 mt-1">
                Tapahtumakohtaiset keskusteluketjut
              </h2>
              <p className="text-xs text-slate-500">
                Tapahtumaviestit pysyvät erillään mätsien yksityisviesteistä ja huonepalstasta.
              </p>
            </div>
          </div>

          {chatError && (
            <p role="alert" className="rounded-lg bg-rose-50 p-2 text-xs text-rose-800">
              {chatError}
            </p>
          )}

          {(!showingEventThread || !selectedEventChatOption) && (
            <div className="space-y-2">
            {eventChatOptions.length === 0 ? (
              <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                Et ole merkinnyt itseäsi “Menossa” yhteenkään tapahtumaan.
              </p>
            ) : (
              eventChatOptions.map((channel) => {
                const active = activeChatChannel?.id === channel.id
                const eventId = channel.eventId
                const unread = unreadChatChannelIds.has(channel.id)
                return (
                  <button
                    key={channel.id}
                    type="button"
                    onClick={() => {
                      setSelectedEventId(eventId)
                      setShowingEventThread(true)
                      onActiveChatChannelChange({ id: channel.id, title: channel.title })
                    }}
                    className={`w-full rounded-xl border p-3 text-left transition-colors ${
                      active
                        ? 'border-amber-400 bg-amber-50'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-bold text-slate-900">
                          {channel.title}
                        </span>
                        <span
                          className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[9px] font-bold ${
                            channel.isEventActive
                              ? 'bg-[#2F5D50] text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {channel.isEventActive
                            ? 'Aktiivinen tapahtuma'
                            : 'Päättynyt tapahtuma — vain historia'}
                        </span>
                      </span>
                      {unread && (
                        <span className="shrink-0 rounded-full border border-white bg-[var(--color-carmine)] px-2 py-0.5 text-[9px] font-bold text-white">
                          Uusi viesti
                        </span>
                      )}
                    </span>
                    {channel.messageCount === 0 ? (
                      <span className="mt-1 block text-[10px] text-slate-500">
                        Ei vielä viestejä — avaa ja aloita keskustelu
                      </span>
                    ) : (
                      <>
                        <span className="mt-1 block truncate text-[10px] text-slate-600">
                          {channel.lastSenderName}: {channel.lastMessage}
                        </span>
                        <span className="mt-1 block text-[9px] text-slate-500">
                          {channel.messageCount} viestiä
                          {channel.lastMessageAt
                            ? ` • ${formatChatTimestamp(channel.lastMessageAt)}`
                            : ''}
                        </span>
                      </>
                    )}
                  </button>
                )
              })
            )}
            </div>
          )}

          {showingEventThread &&
            selectedEventChatOption &&
            activeChatChannel?.id.startsWith('event:') && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => {
                  setShowingEventThread(false)
                  onActiveChatChannelChange(null)
                }}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                ← Takaisin omiin tapahtumakeskusteluihin
              </button>
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
                <div>
                  <strong>{selectedEventChatOption.title}</strong>
                  {activeEvent?.id === selectedEventId
                    ? ` • ${activeEvent.venue} (${activeEvent.time})`
                    : ''}
                  <span
                    className={`ml-2 inline-flex rounded-full px-2 py-0.5 text-[9px] font-bold ${
                      selectedEventChatOption.isEventActive
                        ? 'bg-[#2F5D50] text-white'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {selectedEventChatOption.isEventActive
                      ? 'Aktiivinen tapahtuma'
                      : 'Päättynyt tapahtuma — vain historia'}
                  </span>
                </div>
                {selectedEventParticipation && (
                  <button
                    type="button"
                    disabled={pendingParticipationEventIds.has(
                      selectedEventParticipation.eventId,
                    )}
                    onClick={() =>
                      void onToggleParticipation(
                        selectedEventParticipation.eventId,
                        selectedEventChatOption.title,
                      )
                    }
                    className="min-h-11 px-3 py-1.5 rounded-lg bg-[var(--color-accent)] text-xs font-bold text-white disabled:opacity-50"
                  >
                    {pendingParticipationEventIds.has(selectedEventParticipation.eventId)
                      ? 'Päivitetään...'
                      : 'Poista Menossa'}
                  </button>
                )}
              </div>

              {participationError && (
                <p role="alert" className="rounded-lg bg-rose-50 p-2 text-xs text-rose-800">
                  {participationError}
                </p>
              )}
              {chatError && (
                <p role="alert" className="rounded-lg bg-rose-50 p-2 text-xs text-rose-800">
                  {chatError}
                </p>
              )}
              <div className="h-52 overflow-y-auto bg-slate-50 rounded-xl p-3 space-y-2.5 text-xs">
                {isLoadingChatMessages && chatMessages.length === 0 ? (
                  <p className="text-slate-400 text-center pt-16">Ladataan viestejä...</p>
                ) : activeChatChannel?.id !== selectedEventChatOption.id ||
                  chatMessages.length === 0 ? (
                  <p className="text-slate-400 text-center pt-16">
                    Ei vielä viestejä — avaa ja aloita keskustelu.
                  </p>
                ) : (
                  chatMessages.map((message) => (
                    <div
                      key={message.id}
                      className={`max-w-[88%] rounded-xl border p-2.5 ${
                        message.senderEmail.trim().toLowerCase() ===
                        currentUserEmail.trim().toLowerCase()
                          ? 'ml-auto border-[#2F5D50] bg-[var(--color-accent-soft)]'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-2 text-[10px] text-slate-500">
                        <strong>
                          {message.senderEmail.trim().toLowerCase() ===
                          currentUserEmail.trim().toLowerCase()
                            ? 'Sinä'
                            : message.senderName}
                        </strong>
                        <time dateTime={message.createdAt}>
                          {formatChatTimestamp(message.createdAt)}
                        </time>
                      </div>
                      <p className="whitespace-pre-wrap break-words text-slate-800">
                        {message.body}
                      </p>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={(event) => void handleEventChatSubmit(event)} className="flex gap-2">
                <input
                  value={eventChatInput}
                  onChange={(event) => setEventChatInput(event.target.value)}
                  maxLength={2000}
                  disabled={
                    !selectedEventChatOption.isEventActive ||
                    activeChatChannel?.id !== selectedEventChatOption.id ||
                    !selectedEventParticipation
                  }
                  placeholder={
                    !selectedEventChatOption.isEventActive
                      ? 'Päättyneen tapahtuman keskustelu on vain luettavissa.'
                      : 'Kirjoita tapahtumaviesti...'
                  }
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs disabled:bg-slate-100"
                />
                <button
                  type="submit"
                  disabled={
                    !eventChatInput.trim() ||
                    isSendingChatMessage ||
                    !selectedEventChatOption.isEventActive ||
                    activeChatChannel?.id !== selectedEventChatOption.id ||
                    !selectedEventParticipation
                  }
                  className="min-h-11 px-4 py-2 rounded-xl bg-[var(--color-accent)] text-white text-xs font-bold hover:brightness-95 disabled:opacity-50"
                >
                  {isSendingChatMessage ? '...' : 'Lähetä'}
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* EU-tietosuoja- ja läpinäkyvyysnäkymä (tumma teema, WCAG AAA -kontrastit) */}
      {section === 'data_transparency' && (
        <div className="bg-[#1F1A17] text-white rounded-3xl p-4 md:p-5 border border-white/20 space-y-4 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[#E7F1EF] font-mono text-[10px] font-bold">
                <ShieldCheck aria-hidden="true" size={13} strokeWidth={2} />
                DATA &amp; TIETOSUOJA (GDPR)
              </span>
              <h2 className="text-base font-extrabold text-white">
                Mitä tietoa käsitellään ja miten hallitset omia tietojasi?
              </h2>
              <p className="text-white/95 leading-relaxed">
                Sovellusdata tallentuu EU-alueen PostgreSQL-tietokantaan. Voit tarkastella,
                ladata ja poistaa omat henkilötietosi milloin tahansa profiiliasetuksista.
              </p>
            </div>
            <button
              type="button"
              onClick={resetCommunityState}
              className="inline-flex min-h-11 items-center gap-1.5 px-3 py-2 rounded-xl bg-[#9E4B16] hover:brightness-110 border border-white/25 text-white text-xs font-bold shrink-0"
            >
              {resetCommunityToast && <Check aria-hidden="true" size={14} strokeWidth={2} />}
              {resetCommunityToast
                ? 'Yhteisötila palautettu!'
                : 'Nollaa oma yhteisötila'}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <section className="rounded-3xl border border-white/25 bg-white/10 p-3.5 space-y-2">
              <h3 className="inline-flex items-center gap-1.5 font-bold text-white">
                <Handshake aria-hidden="true" size={15} strokeWidth={2} className="text-[#E7F1EF]" />
                Mätsien chat — luottamuspiiri
              </h3>
              <p className="text-[11px] leading-relaxed text-white/95">
                Kanava <code className="rounded bg-black/30 px-1 py-0.5 text-[#E7F1EF]">family:&lt;matchId&gt;</code> on vain kahden perheen välinen
                yksityiskeskustelu. Se avautuu vasta molemminpuolisen hyväksynnän jälkeen (
                {matchedIds.length} mätsiä), ja viestit poistuvat pysyvästi profiilin poiston yhteydessä.
              </p>
            </section>

            <section className="rounded-3xl border border-white/25 bg-white/10 p-3.5 space-y-2">
              <h3 className="inline-flex items-center gap-1.5 font-bold text-white">
                <Hash aria-hidden="true" size={15} strokeWidth={2} className="text-[#E7F1EF]" />
                Hoodit &amp; lähikanavat — nick-tila
              </h3>
              <p className="text-[11px] leading-relaxed text-white/95">
                Hoodit ovat erillään mätsikeskusteluista. Nick-tilassa muille
                näytetään esimerkiksi <code className="rounded bg-black/30 px-1 py-0.5 text-[#E7F1EF]">KotiKetunPerhe</code>, ei sähköpostiosoitetta eikä
                oikeaa perhenimeä. Profiilin poiston yhteydessä yhteisöviestit jäävät kanaville
                anonymisoituna (<strong>Poistunut käyttäjä</strong>).
              </p>
            </section>

            <section className="rounded-3xl border border-white/25 bg-white/10 p-3.5 space-y-2">
              <h3 className="inline-flex items-center gap-1.5 font-bold text-white">
                <CalendarDays aria-hidden="true" size={15} strokeWidth={2} className="text-[#E7F1EF]" />
                Tapahtumachat — tapahtumakohtainen
              </h3>
              <p className="text-[11px] leading-relaxed text-white/95">
                <code className="rounded bg-black/30 px-1 py-0.5 text-[#E7F1EF]">event:&lt;eventId&gt;</code>-kanava kuuluu vain kyseiselle tapahtumalle.
                Osallistuminen on oletuksena anonyymiä, ja profiilin poisto irrottaa sähköpostisi
                ja vaihtaa nimellä kirjoitetut viestit muotoon <strong>Poistunut käyttäjä</strong>.
              </p>
            </section>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <section className="rounded-3xl border border-white/25 bg-white/10 p-3.5 space-y-2">
              <h3 className="inline-flex items-center gap-1.5 font-bold text-[#E7F1EF]">
                <MapPin aria-hidden="true" size={15} strokeWidth={2} />
                Sijaintitietojen minimointi
              </h3>
              <p className="text-[11px] leading-relaxed text-white/95">
                Muille perheille näytetään vain karkea alue ja hakusäde ({profile.homeCity},{' '}
                {profile.area}, max {profile.filters.maxDistanceKm} km). Tarkka kotikoordinaatti ja
                Digitransit-osoitehaulla haettu katuosoite näkyvät vain sinulle itsellesi — yksittäiselle
                perhemätsille tarkka sijainti jaetaan vain erillisellä luvallasi (nyt jaettu{' '}
                {profile.privacy.sharedExactLocationFamilyIds.length} perhemätsille).
              </p>
            </section>

            <section className="rounded-3xl border border-white/25 bg-white/10 p-3.5 space-y-2">
              <h3 className="inline-flex items-center gap-1.5 font-bold text-white">
                <Database aria-hidden="true" size={15} strokeWidth={2} className="text-[#E7F1EF]" />
                GDPR-vienti &amp; pysyvä poisto
              </h3>
              <p className="text-[11px] leading-relaxed text-white/95">
                <strong>Omien tietojen vienti (GDPR 15 &amp; 20 art.):</strong> lataa JSON-kopion
                omasta profiilistasi, ilmoittautumisistasi, minimoiduista mätsiviitteistä sekä{' '}
                <strong>vain itse lähettämistäsi viesteistä</strong> (muiden käyttäjien viestejä ei
                luovuteta). <strong>Profiilin poisto (17 art.):</strong> poistaa profiilin, mätsit,
                perhemätsien chatit, ilmoittautumiset ja käyttölokit pysyvästi.
              </p>
            </section>
          </div>

          <section className="rounded-2xl border border-white/25 bg-black/35 p-3.5 space-y-3">
            <h3 className="inline-flex items-center gap-1.5 font-bold text-white">
              <Lock aria-hidden="true" size={15} strokeWidth={2} className="text-[#E7F1EF]" />
              Käyttäjän tietosuoja- ja GDPR-toiminnot
            </h3>
            <ul className="list-disc space-y-1 pl-5 text-[11px] leading-relaxed text-white/95">
              <li>
                Google-tilillä tunnistautuminen varmistaa käyttäjän; sähköpostiosoitetta ei
                näytetä muille julkisena tietona.
              </li>
              <li>
                AI-apuri (<strong>Tralalero Taapero</strong>) vaatii erillisen suostumuksen
                ensimmäisellä käytöllä. Se välittää Google Gemini API:in vain perheprofiilin
                karkean kontekstin (karkea alue, lasten ikäryhmät, kiinnostukset, hakuasetukset),
                enintään 12 lähitapahtuman grounding-tiedot ja istunnon viestit (max 8) — ei koskaan
                tarkkaa kotiosoitetta, koordinaatteja tai sähköpostia. Katso Googlen tietojenkäsittely:{' '}
                <a
                  href="https://ai.google.dev/gemini-api/terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#E7F1EF] underline underline-offset-2 hover:text-white"
                >
                  Gemini API Terms (ai.google.dev/gemini-api/terms)
                </a>
                . Kiintiölokiin tallentuu vain 10 kpl / 24 h -laskuri.
              </li>
              <li>
                Hallitse näkyvyyttä, sijaintia, evästeitä, tietojen vientiä ja profiilin poistoa
                suoraan profiiliasetuksista:
              </li>
            </ul>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {onOpenProfileSettings && (
                <button
                  type="button"
                  onClick={onOpenProfileSettings}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#E7F1EF] px-3.5 py-2 text-xs font-bold text-[#1A3C34] transition hover:brightness-95"
                >
                  <Settings aria-hidden="true" size={15} strokeWidth={2} />
                  Avaa profiilin tietosuoja-asetukset
                </button>
              )}
              <a
                href="/api/akocoreproto-antigravity/gdpr/export"
                download
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-[#1F1A17] transition hover:bg-stone-100"
              >
                <Download aria-hidden="true" size={15} strokeWidth={2} />
                Lataa omat tietoni (GDPR)
              </a>
              <a
                href="/tietosuoja"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-white/20"
              >
                <ShieldCheck aria-hidden="true" size={15} strokeWidth={2} />
                Tietosuojaseloste (luonnos)
              </a>
              {onOpenProfileSettings && (
                <button
                  type="button"
                  onClick={onOpenProfileSettings}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-950/90 px-3.5 py-2 text-xs font-bold text-rose-100 transition hover:bg-rose-900"
                >
                  <Trash2 aria-hidden="true" size={15} strokeWidth={2} />
                  Poista profiilini (asetukset)
                </button>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Oikean alanurkan vakava tummanharmaa Data & Tietosuoja -painike (sisällön alareunassa, ei päänavigaation päällä) */}
      <div className="flex justify-end pt-2">
        <button
          type="button"
          onClick={() =>
            setHubSection(section === 'data_transparency' ? 'event_chat' : 'data_transparency')
          }
          aria-pressed={section === 'data_transparency'}
          className={`inline-flex min-h-11 items-center gap-2 rounded-2xl border px-4 py-2 text-xs font-bold shadow-xs transition-colors ${
            section === 'data_transparency'
              ? 'border-[#7E7A70] bg-[#1F1A17] text-white ring-2 ring-[#7E7A70]/60'
              : 'border-[#7E7A70] bg-[#3A3733] text-[#F0EEE9] hover:bg-[#2E211B]'
          }`}
        >
          <ShieldCheck aria-hidden="true" size={15} strokeWidth={2} className="shrink-0" />
          <span>Data &amp; Tietosuoja</span>
        </button>
      </div>
    </div>
  )
}