'use client'

import { useCallback, useEffect, useState } from 'react'
import { detectClientAppRegion } from '@/lib/akocoreproto-antigravity/regions'
import type { CanonicalEvent, FeedSourceId } from '@/lib/akocoreproto-antigravity'
import type { EventFeedDebug, FeedSourcesMeta } from './DebugMonitorPanels'
import type { FamilyEvent } from '@/lib/perhepiiri/protoData'

export type EventFeedStatus = 'loading' | 'live-api' | 'fallback'

interface AgSyncRunSummary {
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

interface AgEventsApiPayload {
  events?: CanonicalEvent[]
  total?: number
  countsBySource?: Partial<Record<FeedSourceId, number>>
  countsByCategory?: Record<string, number>
  countsByMunicipality?: Record<string, number>
  syncMeta?: {
    lastSyncedAt?: string | null
    latestRuns?: AgSyncRunSummary[]
  }
}

function formatAgEventTime(startIso?: string | null, endIso?: string | null): string {
  if (!startIso) return 'Katso ajankohta'
  const start = new Date(startIso)
  if (Number.isNaN(start.getTime())) return startIso
  const datePart = start.toLocaleDateString('fi-FI', {
    weekday: 'short',
    day: 'numeric',
    month: 'numeric',
    timeZone: 'Europe/Helsinki',
  })
  const startTimePart = start.toLocaleTimeString('fi-FI', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Helsinki',
  })
  if (endIso) {
    const end = new Date(endIso)
    if (!Number.isNaN(end.getTime())) {
      const endTimePart = end.toLocaleTimeString('fi-FI', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Europe/Helsinki',
      })
      return `${datePart} klo ${startTimePart}–${endTimePart}`
    }
  }
  return `${datePart} klo ${startTimePart}`
}

function mapCanonicalEventToFamilyEvent(evt: CanonicalEvent): FamilyEvent {
  const isLahella = evt.source === 'lahella'
  const resolvedUrl =
    evt.url ||
    (isLahella
      ? `https://www.lahella.fi/fi-FI/activities/${encodeURIComponent(evt.sourceId)}/`
      : undefined)
  const baseDescription = evt.description?.trim() || ''
  const attributedDescription =
    isLahella && !/lähde:\s*lähellä\.fi/i.test(baseDescription)
      ? baseDescription
        ? `${baseDescription}\n\nLähde: Lähellä.fi`
        : 'Lähde: Lähellä.fi'
      : baseDescription || undefined
  const coordsTuple: [number, number] | undefined =
    evt.venue.lat !== null && evt.venue.lon !== null
      ? [evt.venue.lat, evt.venue.lon]
      : undefined
  const addressParts = [
    evt.venue.streetAddress,
    evt.venue.postalCode,
    evt.venue.municipality,
  ].filter(Boolean)

  return {
    id: evt.id,
    title: evt.title,
    city: evt.venue.municipality || 'Helsinki',
    venue: evt.venue.name || evt.venue.streetAddress || 'Pääkaupunkiseutu',
    address: addressParts.length > 0 ? addressParts.join(', ') : undefined,
    time: formatAgEventTime(evt.startTime, evt.endTime),
    ageGroup: evt.ageGroup || 'Lapset & perheet',
    price: evt.priceText || (evt.isFree ? 'Maksuton' : 'Katso tiedot'),
    coords: coordsTuple as [number, number],
    url: resolvedUrl,
    source: evt.source,
    organizerName: evt.organizerName ?? undefined,
    organizerUrl: evt.organizerUrl ?? undefined,
    registrationStatus: evt.registrationStatus,
    description: attributedDescription,
    tags: isLahella ? Array.from(new Set([...evt.tags, 'Lähde: Lähellä.fi'])) : evt.tags,
    keywords: evt.tags,
  }
}

export interface UseEventsFeedOptions {
  onLogSelection: (action: string, detail: string) => void
}

export interface EventsFeedState {
  events: FamilyEvent[]
  eventFeedStatus: EventFeedStatus
  eventFeedSources: FeedSourcesMeta | null
  eventFeedDebug: EventFeedDebug
  loadEventsFeed: (manual?: boolean) => Promise<void>
}

const AG_EVENTS_ENDPOINT = '/api/akocoreproto-antigravity/events'

export function useEventsFeed({ onLogSelection }: UseEventsFeedOptions): EventsFeedState {
  const [events, setEvents] = useState<FamilyEvent[]>([])
  const [eventFeedStatus, setEventFeedStatus] = useState<EventFeedStatus>('loading')
  const [eventFeedSources, setEventFeedSources] = useState<FeedSourcesMeta | null>(null)
  const [eventFeedDebug, setEventFeedDebug] = useState<EventFeedDebug>({
    httpStatus: null,
    count: 0,
    provider: 'akocoreproto-antigravity',
    endpoint: AG_EVENTS_ENDPOINT,
  })

  const loadEventsFeed = useCallback(
    async (manual = false): Promise<void> => {
      setEventFeedStatus('loading')
      try {
        const activeRegion = detectClientAppRegion()
        const agRes = await fetch(
          `${AG_EVENTS_ENDPOINT}?limit=350&category=perhe-ja-harrastus&region=${encodeURIComponent(activeRegion)}`,
          { cache: 'no-store' },
        )
        if (!agRes.ok) {
          throw new Error(`HTTP ${agRes.status}`)
        }

        const agJson = (await agRes.json()) as AgEventsApiPayload
        const agEvents = Array.isArray(agJson.events) ? agJson.events : []
        const mapped = agEvents.map(mapCanonicalEventToFamilyEvent)
        const linkedEventsCount = agEvents.filter(
          (e) => e.source === 'linked-events' || e.source === 'kauniainen-web',
        ).length
        const lahellaCount = agEvents.filter((e) => e.source === 'lahella').length
        const seurakunnatCount = agEvents.filter((e) => e.source === 'seurakunnat').length
        const karoCount = agEvents.filter((e) => e.source === 'karo-eventpulse').length

        const parsedSources: FeedSourcesMeta = {
          linkedEventsCount,
          lahellaCount,
          seurakunnatCount,
          karoCount,
          provider: 'akocoreproto-antigravity',
        }

        setEvents(mapped)
        setEventFeedSources(parsedSources)
        setEventFeedStatus('live-api')
        setEventFeedDebug({
          httpStatus: agRes.status,
          count: mapped.length,
          lahellaCount,
          provider: 'akocoreproto-antigravity',
          endpoint: AG_EVENTS_ENDPOINT,
          totalInDb: typeof agJson.total === 'number' ? agJson.total : mapped.length,
          countsByCategory: agJson.countsByCategory,
          countsByMunicipality: agJson.countsByMunicipality,
          syncMeta: agJson.syncMeta,
        })
        onLogSelection(
          manual ? 'EVENTS_REFRESH' : 'EVENTS_API',
          `HTTP ${agRes.status} • LE:${linkedEventsCount} Lähellä:${lahellaCount} Srk:${seurakunnatCount} Karo:${karoCount}`,
        )
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'fetch_failed'
        setEvents([])
        setEventFeedSources(null)
        setEventFeedStatus('fallback')
        setEventFeedDebug({
          httpStatus: null,
          errorDetail: errMsg,
          count: 0,
          provider: 'akocoreproto-antigravity',
          endpoint: AG_EVENTS_ENDPOINT,
        })
        onLogSelection(manual ? 'EVENTS_REFRESH' : 'EVENTS_API', `ERROR • ${errMsg}`)
      }
    },
    [onLogSelection],
  )

  useEffect(() => {
    void loadEventsFeed(false)
  }, [loadEventsFeed])

  return {
    events,
    eventFeedStatus,
    eventFeedSources,
    eventFeedDebug,
    loadEventsFeed,
  }
}
