'use client'

import { useCallback, useEffect, useState } from 'react'
import type { CanonicalEvent, FeedSourceId } from '@/lib/akocoreproto-antigravity'
import type { EventFeedDebug, FeedSourcesMeta } from './DebugMonitorPanels'
import { fetchKaroEventsFeed } from './eventFeedClient'
import { INITIAL_EVENTS } from './protoData'
import type { FamilyEvent } from './protoData'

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

export function useEventsFeed({ onLogSelection }: UseEventsFeedOptions): EventsFeedState {
  const [events, setEvents] = useState<FamilyEvent[]>(INITIAL_EVENTS)
  const [eventFeedStatus, setEventFeedStatus] = useState<EventFeedStatus>('loading')
  const [eventFeedSources, setEventFeedSources] = useState<FeedSourcesMeta | null>(null)
  const [eventFeedDebug, setEventFeedDebug] = useState<EventFeedDebug>({
    httpStatus: null,
    count: 0,
  })

  const loadEventsFeed = useCallback(
    async (manual = false): Promise<void> => {
      setEventFeedStatus('loading')
      try {
        // 1. Prefer deterministic PostgreSQL layer (/api/akocoreproto-antigravity/events)
        try {
          const agRes = await fetch(
            '/api/akocoreproto-antigravity/events?limit=350&category=perhe-ja-harrastus',
            { cache: 'no-store' },
          )
          if (agRes.ok) {
            const agJson = (await agRes.json()) as AgEventsApiPayload
            const agEvents = Array.isArray(agJson.events) ? agJson.events : []
            if (agEvents.length > 0) {
              const mapped = agEvents.map(mapCanonicalEventToFamilyEvent)
              const linkedEventsCount = agEvents.filter(
                (e) => e.source === 'linked-events' || e.source === 'kauniainen-web',
              ).length
              const lahellaCount = agEvents.filter((e) => e.source === 'lahella').length
              const seurakunnatCount = agEvents.filter(
                (e) => e.source === 'seurakunnat',
              ).length

              const parsedSources: FeedSourcesMeta = {
                linkedEventsCount,
                lahellaCount,
                seurakunnatCount,
                karoCount: 0,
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
                endpoint: '/api/akocoreproto-antigravity/events',
                totalInDb: typeof agJson.total === 'number' ? agJson.total : mapped.length,
                countsByCategory: agJson.countsByCategory,
                countsByMunicipality: agJson.countsByMunicipality,
                syncMeta: agJson.syncMeta,
              })
              onLogSelection(
                manual ? 'EVENTS_REFRESH' : 'EVENTS_API',
                `HTTP ${agRes.status} • LE:${linkedEventsCount} Lähellä:${lahellaCount} Srk:${seurakunnatCount}`,
              )
              return
            }
          }
        } catch {
          // Fall through cleanly to legacy /api/events when Postgres v2 is unavailable or empty.
        }

        // 2. Fallback to legacy /api/events
        const result = await fetchKaroEventsFeed('/api/events')
        const nextEvents = Array.isArray(result?.events)
          ? result.events
          : Array.isArray(result)
            ? (result as unknown as FamilyEvent[])
            : INITIAL_EVENTS

        const rawPayload = result as
          | {
              sources?: {
                karoCount?: number
                lahellaCount?: number
                linkedEventsCount?: number
              }
              lahellaDebug?: {
                configured?: boolean
                url?: string
                status?: number | null
                error?: string
                rawItems?: number
                pksItems?: number
                familyItems?: number
                filteredItems?: number
                pagesFetched?: number
                elapsedMs?: number
              }
              sourceTiming?: {
                responseTimeoutMs: number
                lahellaTimeoutMs: number
                linkedEventsTimeoutMs: number
                eventPulseTimeoutMs: number
                kauniainenTimeoutMs: number
              }
            }
          | undefined

        const parsedSources: FeedSourcesMeta | null = rawPayload?.sources
          ? {
              karoCount: Number(rawPayload.sources.karoCount ?? 0),
              lahellaCount: Number(rawPayload.sources.lahellaCount ?? 0),
              linkedEventsCount: Number(rawPayload.sources.linkedEventsCount ?? 0),
              provider: 'legacy-api-events',
            }
          : null

        setEvents(nextEvents.length > 0 ? nextEvents : INITIAL_EVENTS)
        setEventFeedSources(parsedSources)
        setEventFeedStatus(result?.sourceStatus === 'live-api' ? 'live-api' : 'fallback')
        setEventFeedDebug({
          httpStatus: typeof result?.httpStatus === 'number' ? result.httpStatus : 200,
          errorDetail: result?.errorDetail,
          count: typeof result?.rawCount === 'number' ? result.rawCount : nextEvents.length,
          provider: 'legacy-api-events',
          endpoint: '/api/events',
          sourceTiming: rawPayload?.sourceTiming,
          lahellaDebug: rawPayload?.lahellaDebug,
        })
        const statusStr = result?.httpStatus ? `HTTP ${result.httpStatus}` : 'LOCAL_FALLBACK'
        const sourceSummary = parsedSources
          ? `LE:${parsedSources.linkedEventsCount} Lähellä:${parsedSources.lahellaCount} EP:${parsedSources.karoCount}`
          : `${nextEvents.length} items`
        const detailStr = result?.errorDetail
          ? `${statusStr} • ${result.errorDetail}`
          : `${statusStr} • ${sourceSummary}`
        onLogSelection(manual ? 'EVENTS_REFRESH' : 'EVENTS_API', detailStr)
      } catch (err) {
        setEvents(INITIAL_EVENTS)
        setEventFeedSources(null)
        setEventFeedStatus('fallback')
        const errMsg = err instanceof Error ? err.message : 'fetch_failed'
        setEventFeedDebug({
          httpStatus: null,
          errorDetail: errMsg,
          count: INITIAL_EVENTS.length,
        })
        onLogSelection(manual ? 'EVENTS_REFRESH' : 'EVENTS_API', `FALLBACK • ${errMsg}`)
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
