'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  ExternalLink,
  HeartHandshake,
  Landmark,
  MapPin,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react'
import {
  CAPITAL_REGION_PARISHES,
  haversineDistanceKm,
  resolveEventOrganizer,
  type OrganizerKind,
  type OrganizerSummary,
  type ResolvedEventOrganizer,
} from '@/lib/akocoreproto-antigravity/organizers-directory'
import type { SharedEventCardRecord } from './EventCard'

type SourceTabId = 'seurakunnat' | 'linked-events' | 'lahella' | 'karo-eventpulse' | 'favorites'

export interface OrganizerCardModalProps {
  isOpen: boolean
  organizer: ResolvedEventOrganizer | null
  allEvents: SharedEventCardRecord[]
  homeCoords: [number, number]
  homeAreaLabel: string
  maxDistanceKm: number
  isAuthenticated: boolean
  favoriteKeys: ReadonlySet<string>
  pendingOrganizerKey: string | null
  serverNearbyParishes?: OrganizerSummary[]
  serverAllParishes?: OrganizerSummary[]
  favoriteError?: string | null
  onClose: () => void
  onSelectOrganizer: (organizer: ResolvedEventOrganizer) => void
  onToggleFavorite: (organizer: {
    organizerKey: string
    organizerName: string
    organizerKind: OrganizerKind
    municipality: string | null
    nextFavorite: boolean
  }) => void
  onRequireSignIn?: () => void
  onOpenMap?: (coords: [number, number], label?: string) => void
}

function buildSourceOrganizersFromEvents(
  events: SharedEventCardRecord[],
  predicate: (evt: SharedEventCardRecord) => boolean,
  favoriteKeys: ReadonlySet<string>,
): OrganizerSummary[] {
  const byKey = new Map<
    string,
    {
      organizerKey: string
      organizerName: string
      organizerKind: OrganizerKind
      municipality: string | null
      district: string | null
      url: string | null
      lat: number | null
      lon: number | null
      minDistanceKm: number | null
      count: number
    }
  >()

  for (const evt of events) {
    if (!predicate(evt)) continue
    const resolved = resolveEventOrganizer(evt)
    if (!resolved) continue
    const existing = byKey.get(resolved.organizerKey)
    const evtDist = Number.isFinite(evt.distanceKm) ? evt.distanceKm : null
    const evtLat = Array.isArray(evt.coords) && Number.isFinite(evt.coords[0]) ? evt.coords[0] : null
    const evtLon = Array.isArray(evt.coords) && Number.isFinite(evt.coords[1]) ? evt.coords[1] : null

    if (!existing) {
      byKey.set(resolved.organizerKey, {
        organizerKey: resolved.organizerKey,
        organizerName: resolved.organizerName,
        organizerKind: resolved.organizerKind,
        municipality: resolved.municipality ?? evt.city ?? null,
        district: evt.district ?? null,
        url: resolved.url ?? evt.url ?? null,
        lat: evtLat,
        lon: evtLon,
        minDistanceKm: evtDist,
        count: 1,
      })
    } else {
      existing.count += 1
      if (evtDist !== null && (existing.minDistanceKm === null || evtDist < existing.minDistanceKm)) {
        existing.minDistanceKm = evtDist
        if (evtLat !== null && evtLon !== null) {
          existing.lat = evtLat
          existing.lon = evtLon
        }
        if (evt.district) existing.district = evt.district
      }
      if (!existing.url && (resolved.url || evt.url)) {
        existing.url = resolved.url ?? evt.url ?? null
      }
    }
  }

  return Array.from(byKey.values())
    .map((item) => ({
      organizerKey: item.organizerKey,
      organizerName: item.organizerName,
      organizerKind: item.organizerKind,
      municipality: item.municipality,
      district: item.district,
      url: item.url,
      lat: item.lat,
      lon: item.lon,
      distanceKm: item.minDistanceKm,
      upcomingEventCount: item.count,
      isFavorite: favoriteKeys.has(item.organizerKey),
    }))
    .sort((a, b) => {
      const distA = a.distanceKm ?? 999
      const distB = b.distanceKm ?? 999
      if (distA !== distB) return distA - distB
      if (b.upcomingEventCount !== a.upcomingEventCount) {
        return b.upcomingEventCount - a.upcomingEventCount
      }
      return a.organizerName.localeCompare(b.organizerName, 'fi')
    })
}

export function OrganizerCardModal({
  isOpen,
  organizer,
  allEvents,
  homeCoords,
  homeAreaLabel,
  maxDistanceKm,
  isAuthenticated,
  favoriteKeys,
  pendingOrganizerKey,
  serverNearbyParishes,
  serverAllParishes,
  favoriteError,
  onClose,
  onSelectOrganizer,
  onToggleFavorite,
  onRequireSignIn,
  onOpenMap,
}: OrganizerCardModalProps) {
  const [activeSourceTab, setActiveSourceTab] = useState<SourceTabId>('seurakunnat')
  const [showAllParishes, setShowAllParishes] = useState(false)
  const [directorySearch, setDirectorySearch] = useState('')

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  // Compute live events grouped by organizerKey
  const liveEventsByOrganizerKey = useMemo(() => {
    const map = new Map<string, SharedEventCardRecord[]>()
    for (const evt of allEvents) {
      const resolved = resolveEventOrganizer(evt)
      if (!resolved) continue
      const existing = map.get(resolved.organizerKey)
      if (existing) {
        existing.push(evt)
      } else {
        map.set(resolved.organizerKey, [evt])
      }
    }
    return map
  }, [allEvents])

  // Automatically pick the most relevant source tab when opening for a clicked organizer
  useEffect(() => {
    if (!isOpen || !organizer) return
    setShowAllParishes(false)
    setDirectorySearch('')
    if (organizer.organizerKind === 'seurakunta') {
      setActiveSourceTab('seurakunnat')
      return
    }
    const orgEvents = liveEventsByOrganizerKey.get(organizer.organizerKey) ?? []
    const firstSource = orgEvents[0]?.source
    if (firstSource === 'lahella') {
      setActiveSourceTab('lahella')
    } else if (firstSource === 'karo-eventpulse') {
      setActiveSourceTab('karo-eventpulse')
    } else if (firstSource === 'linked-events' || firstSource === 'kauniainen-web') {
      setActiveSourceTab('linked-events')
    } else {
      setActiveSourceTab('seurakunnat')
    }
  }, [isOpen, organizer?.organizerKey])

  const allParishesList = useMemo<OrganizerSummary[]>(() => {
    if (serverAllParishes && serverAllParishes.length > 0) {
      return serverAllParishes.map((parish) => {
        const liveCount = liveEventsByOrganizerKey.get(parish.organizerKey)?.length ?? 0
        return {
          ...parish,
          upcomingEventCount: Math.max(parish.upcomingEventCount, liveCount),
          isFavorite: favoriteKeys.has(parish.organizerKey),
        }
      })
    }

    return CAPITAL_REGION_PARISHES.map((entry) => {
      const dist = haversineDistanceKm(homeCoords[0], homeCoords[1], entry.lat, entry.lon)
      const liveCount = liveEventsByOrganizerKey.get(entry.organizerKey)?.length ?? 0
      return {
        organizerKey: entry.organizerKey,
        organizerName: entry.name,
        organizerKind: 'seurakunta' as const,
        municipality: entry.municipality,
        district: entry.district,
        url: entry.url,
        lat: entry.lat,
        lon: entry.lon,
        distanceKm: dist,
        upcomingEventCount: liveCount,
        isFavorite: favoriteKeys.has(entry.organizerKey),
      }
    }).sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999))
  }, [serverAllParishes, homeCoords, liveEventsByOrganizerKey, favoriteKeys])

  const nearbyParishesList = useMemo<OrganizerSummary[]>(() => {
    if (serverNearbyParishes && serverNearbyParishes.length > 0) {
      return serverNearbyParishes.map((parish) => {
        const liveCount = liveEventsByOrganizerKey.get(parish.organizerKey)?.length ?? 0
        return {
          ...parish,
          upcomingEventCount: Math.max(parish.upcomingEventCount, liveCount),
          isFavorite: favoriteKeys.has(parish.organizerKey),
        }
      })
    }
    return allParishesList.filter(
      (parish) =>
        parish.distanceKm !== null &&
        parish.distanceKm !== undefined &&
        parish.distanceKm <= maxDistanceKm,
    )
  }, [serverNearbyParishes, allParishesList, maxDistanceKm, liveEventsByOrganizerKey, favoriteKeys])

  const linkedEventsOrganizers = useMemo(
    () =>
      buildSourceOrganizersFromEvents(
        allEvents,
        (evt) => evt.source === 'linked-events' || evt.source === 'kauniainen-web' || !evt.source,
        favoriteKeys,
      ),
    [allEvents, favoriteKeys],
  )

  const lahellaOrganizers = useMemo(
    () =>
      buildSourceOrganizersFromEvents(
        allEvents,
        (evt) => evt.source === 'lahella',
        favoriteKeys,
      ),
    [allEvents, favoriteKeys],
  )

  const karoOrganizers = useMemo(
    () =>
      buildSourceOrganizersFromEvents(
        allEvents,
        (evt) => evt.source === 'karo-eventpulse',
        favoriteKeys,
      ),
    [allEvents, favoriteKeys],
  )

  const favoriteOrganizersList = useMemo<OrganizerSummary[]>(() => {
    const byKey = new Map<string, OrganizerSummary>()
    for (const item of [
      ...allParishesList,
      ...linkedEventsOrganizers,
      ...lahellaOrganizers,
      ...karoOrganizers,
    ]) {
      if (!favoriteKeys.has(item.organizerKey)) continue
      if (!byKey.has(item.organizerKey)) {
        byKey.set(item.organizerKey, { ...item, isFavorite: true })
      }
    }
    return Array.from(byKey.values()).sort(
      (a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999),
    )
  }, [allParishesList, linkedEventsOrganizers, lahellaOrganizers, karoOrganizers, favoriteKeys])

  if (!isOpen || !organizer) return null

  const isSelectedFavorite = favoriteKeys.has(organizer.organizerKey)
  const isSelectedPending = pendingOrganizerKey === organizer.organizerKey
  const matchingEntry =
    allParishesList.find((p) => p.organizerKey === organizer.organizerKey) ??
    linkedEventsOrganizers.find((p) => p.organizerKey === organizer.organizerKey) ??
    lahellaOrganizers.find((p) => p.organizerKey === organizer.organizerKey) ??
    karoOrganizers.find((p) => p.organizerKey === organizer.organizerKey)

  const selectedEvents = liveEventsByOrganizerKey.get(organizer.organizerKey) ?? []
  const OrganizerIcon = organizer.organizerKind === 'seurakunta' ? Landmark : Building2

  const rawTabItems: OrganizerSummary[] =
    activeSourceTab === 'seurakunnat'
      ? showAllParishes
        ? allParishesList
        : nearbyParishesList
      : activeSourceTab === 'linked-events'
        ? linkedEventsOrganizers
        : activeSourceTab === 'lahella'
          ? lahellaOrganizers
          : activeSourceTab === 'karo-eventpulse'
            ? karoOrganizers
            : favoriteOrganizersList

  const normalizedSearch = directorySearch.trim().toLowerCase()
  const visibleDirectoryItems = normalizedSearch
    ? rawTabItems.filter((item) =>
        `${item.organizerName} ${item.municipality ?? ''} ${item.district ?? ''}`
          .toLowerCase()
          .includes(normalizedSearch),
      )
    : rawTabItems

  const handleToggleFavoriteClick = (target: {
    organizerKey: string
    organizerName: string
    organizerKind: OrganizerKind
    municipality: string | null
    isCurrentlyFavorite: boolean
  }) => {
    if (!isAuthenticated) {
      onRequireSignIn?.()
      return
    }
    onToggleFavorite({
      organizerKey: target.organizerKey,
      organizerName: target.organizerName,
      organizerKind: target.organizerKind,
      municipality: target.municipality,
      nextFavorite: !target.isCurrentlyFavorite,
    })
  }

  const sourceTabs: Array<{
    id: SourceTabId
    label: string
    count: number
    icon: typeof Landmark
  }> = [
    {
      id: 'seurakunnat',
      label: 'Seurakunnat',
      count: nearbyParishesList.length,
      icon: Landmark,
    },
    {
      id: 'linked-events',
      label: 'Kunnat & kirjastot',
      count: linkedEventsOrganizers.length,
      icon: Building2,
    },
    {
      id: 'lahella',
      label: 'Järjestöt (Lähellä.fi)',
      count: lahellaOrganizers.length,
      icon: HeartHandshake,
    },
    ...(karoOrganizers.length > 0
      ? [
          {
            id: 'karo-eventpulse' as const,
            label: 'EventPulse',
            count: karoOrganizers.length,
            icon: Sparkles,
          },
        ]
      : []),
    {
      id: 'favorites',
      label: 'Suosikit',
      count: favoriteKeys.size,
      icon: Star,
    },
  ]

  return (
    <div
      className="absolute inset-0 z-40 flex flex-col overflow-hidden bg-[var(--color-surface)]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="organizer-card-modal-title"
    >
      {/* Full-shell top header */}
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--color-border)] bg-[var(--color-bg)] px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            aria-label="Palaa tapahtumanäkymään"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] transition-colors hover:bg-white"
          >
            <ArrowLeft aria-hidden="true" size={18} strokeWidth={2} />
          </button>
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#2F5D50]">
              Järjestäjäkortti &amp; tapahtumalähteet
            </p>
            <h2
              id="organizer-card-modal-title"
              className="truncate text-base font-bold text-[var(--color-ink)] sm:text-lg"
            >
              {organizer.organizerName}
            </h2>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Sulje järjestäjäkortti"
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] transition-colors hover:bg-white"
        >
          <X aria-hidden="true" size={18} strokeWidth={2} />
        </button>
      </header>

      {/* Scrollable full-shell body */}
      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6">
        {/* Selected Organizer Card */}
        <section className="space-y-3 rounded-3xl border border-[var(--color-border)] bg-[var(--color-bg)] p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                organizer.organizerKind === 'seurakunta'
                  ? 'border border-[#2F5D50]/45 bg-[#E7F1EF] text-[#1A3C34]'
                  : 'border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)]'
              }`}
            >
              <OrganizerIcon aria-hidden="true" size={12} strokeWidth={2} />
              {organizer.organizerKind === 'seurakunta' ? 'Seurakunta' : 'Tapahtumajärjestäjä'}
            </span>
            {organizer.municipality && (
              <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-ink-muted)]">
                {matchingEntry?.district
                  ? `${matchingEntry.district} (${organizer.municipality})`
                  : organizer.municipality}
              </span>
            )}
            {matchingEntry?.distanceKm !== null && matchingEntry?.distanceKm !== undefined && (
              <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-ink)]">
                {matchingEntry.distanceKm} km
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isSelectedPending}
              aria-pressed={isSelectedFavorite}
              onClick={() =>
                handleToggleFavoriteClick({
                  organizerKey: organizer.organizerKey,
                  organizerName: organizer.organizerName,
                  organizerKind: organizer.organizerKind,
                  municipality: organizer.municipality,
                  isCurrentlyFavorite: isSelectedFavorite,
                })
              }
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition disabled:cursor-wait disabled:opacity-60 ${
                isSelectedFavorite
                  ? 'border border-[#2F5D50] bg-[#2F5D50] text-white hover:brightness-110'
                  : 'bg-[var(--color-accent)] text-white hover:brightness-95'
              }`}
            >
              <Star
                aria-hidden="true"
                size={15}
                strokeWidth={2}
                className={isSelectedFavorite ? 'fill-current' : ''}
              />
              {isSelectedPending
                ? 'Tallennetaan…'
                : isSelectedFavorite
                  ? 'Suosikkijärjestäjä (poista)'
                  : 'Merkitse suosikiksi'}
            </button>

            {organizer.url && (
              <a
                href={organizer.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--color-ink)] transition-colors hover:bg-white"
              >
                <ExternalLink aria-hidden="true" size={14} strokeWidth={2} />
                Järjestäjän sivut
              </a>
            )}

            {onOpenMap &&
              matchingEntry?.lat !== null &&
              matchingEntry?.lat !== undefined &&
              matchingEntry?.lon !== null &&
              matchingEntry?.lon !== undefined && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenMap(
                      [matchingEntry.lat as number, matchingEntry.lon as number],
                      organizer.organizerName,
                    )
                    onClose()
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--color-ink)] transition-colors hover:bg-white"
                >
                  <MapPin aria-hidden="true" size={14} strokeWidth={2} />
                  Näytä kartalla
                </button>
              )}
          </div>

          {!isAuthenticated && (
            <p className="text-[11px] text-[var(--color-ink-muted)]">
              Kirjaudu Google-tilillä tallentaaksesi suosikkijärjestäjät pysyvästi profiiliisi.
            </p>
          )}
          {favoriteError && (
            <p className="rounded-xl border border-[var(--color-carmine)]/40 bg-rose-50 px-3 py-2 text-xs font-semibold text-[var(--color-carmine)]">
              {favoriteError}
            </p>
          )}

          {/* Upcoming events by this organizer */}
          <div className="space-y-2 border-t border-[var(--color-border)] pt-3">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--color-ink-muted)]">
              <CalendarDays aria-hidden="true" size={14} strokeWidth={2} />
              Tulevat tapahtumat ({selectedEvents.length})
            </h3>
            {selectedEvents.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-2.5 text-xs text-[var(--color-ink-muted)]">
                Tällä hetkellä etäisyysrajauksessa ei näy tulevia tapahtumia tälle järjestäjälle.
                Voit silti merkitä järjestäjän suosikiksi.
              </p>
            ) : (
              <ul className="grid grid-cols-1 gap-1.5 md:grid-cols-2">
                {selectedEvents.slice(0, 6).map((evt) => (
                  <li
                    key={evt.id}
                    className="flex items-start justify-between gap-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--color-ink)]">{evt.title}</p>
                      <p className="mt-0.5 text-[11px] text-[var(--color-ink-muted)]">
                        {evt.venue} · {evt.time} · {evt.distanceKm} km
                      </p>
                    </div>
                    {evt.url && (
                      <a
                        href={evt.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Avaa tapahtuman tiedot: ${evt.title}`}
                        className="inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-ink)] hover:bg-white"
                      >
                        <ExternalLink aria-hidden="true" size={14} strokeWidth={2} />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Source tabs & Organizer directory */}
        <section aria-labelledby="organizer-sources-heading" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3
                id="organizer-sources-heading"
                className="text-sm font-bold text-[var(--color-ink)]"
              >
                Tapahtumalähteet &amp; lähijärjestäjät
              </h3>
              <p className="text-[11px] text-[var(--color-ink-muted)]">
                Kotisijainti: <strong>{homeAreaLabel}</strong> · etäisyysrajaus{' '}
                <strong>≤ {maxDistanceKm} km</strong>
              </p>
            </div>

            {activeSourceTab === 'seurakunnat' && (
              <button
                type="button"
                onClick={() => setShowAllParishes((prev) => !prev)}
                className="inline-flex min-h-9 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface)]"
              >
                {showAllParishes
                  ? `Rajaa ≤ ${maxDistanceKm} km (${nearbyParishesList.length})`
                  : `Näytä kaikki (${allParishesList.length})`}
              </button>
            )}
          </div>

          {/* Event source tabs */}
          <div
            role="tablist"
            aria-label="Tapahtumalähteet"
            className="flex flex-wrap gap-1.5 border-b border-[var(--color-border)] pb-2.5"
          >
            {sourceTabs.map((tab) => {
              const TabIcon = tab.icon
              const active = activeSourceTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveSourceTab(tab.id)}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-white'
                      : 'border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-ink)] hover:bg-white'
                  }`}
                >
                  <TabIcon
                    aria-hidden="true"
                    size={14}
                    strokeWidth={2}
                    className={
                      active && tab.id === 'favorites'
                        ? 'fill-white text-white'
                        : tab.id === 'favorites'
                          ? 'fill-[#2F5D50] text-[#2F5D50]'
                          : ''
                    }
                  />
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-[var(--color-surface)] text-[var(--color-ink-muted)]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Search within active source tab */}
          <div className="relative">
            <Search
              aria-hidden="true"
              size={15}
              strokeWidth={2}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-ink-muted)]"
            />
            <input
              type="search"
              value={directorySearch}
              onChange={(event) => setDirectorySearch(event.target.value)}
              placeholder="Hae järjestäjää, seurakuntaa tai aluetta..."
              aria-label="Hae järjestäjää"
              className="min-h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] pl-9 pr-3 py-1.5 text-xs text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus:border-[var(--color-accent)] focus:bg-white"
            />
          </div>

          {/* Organizer list for selected source tab */}
          {visibleDirectoryItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--color-border)] bg-[var(--color-bg)] p-4 text-xs text-[var(--color-ink-muted)]">
              {activeSourceTab === 'favorites'
                ? 'Et ole vielä merkinnyt suosikkijärjestäjiä. Klikkaa tähteä minkä tahansa seurakunnan tai järjestäjän kohdalla.'
                : activeSourceTab === 'seurakunnat' && !showAllParishes && !normalizedSearch
                  ? (
                      <>
                        Yhtään seurakuntaa ei löytynyt {maxDistanceKm} km säteellä.{' '}
                        <button
                          type="button"
                          onClick={() => setShowAllParishes(true)}
                          className="font-bold text-[#2F5D50] underline underline-offset-2"
                        >
                          Näytä kaikki Pääkaupunkiseudun seurakunnat
                        </button>
                      </>
                    )
                  : 'Ei järjestäjiä tässä välilehdessä nykyisellä rajauksella.'}
            </div>
          ) : (
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {visibleDirectoryItems.map((item) => {
                const isFav = favoriteKeys.has(item.organizerKey)
                const isCurrent = item.organizerKey === organizer.organizerKey
                const isPending = pendingOrganizerKey === item.organizerKey
                return (
                  <li
                    key={item.organizerKey}
                    className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 transition-colors ${
                      isCurrent
                        ? 'border-[#2F5D50] bg-[#E7F1EF]/60'
                        : 'border-[var(--color-border)] bg-[var(--color-surface)] hover:bg-[var(--color-bg)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onSelectOrganizer({
                          organizerKey: item.organizerKey,
                          organizerName: item.organizerName,
                          organizerKind: item.organizerKind,
                          municipality: item.municipality,
                          url: item.url ?? null,
                        })
                      }
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-[var(--color-ink)]">
                          {item.organizerName}
                        </span>
                        {item.upcomingEventCount > 0 && (
                          <span className="rounded-full border border-[#2F5D50]/35 bg-[#E7F1EF] px-1.5 py-0.5 text-[10px] font-bold text-[#1A3C34]">
                            {item.upcomingEventCount} tapahtumaa
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[var(--color-ink-muted)]">
                        {item.district && item.municipality
                          ? `${item.district} (${item.municipality})`
                          : item.municipality || 'Pääkaupunkiseutu'}
                        {item.distanceKm !== null && item.distanceKm !== undefined
                          ? ` · ${item.distanceKm} km`
                          : ''}
                      </p>
                    </button>

                    <button
                      type="button"
                      disabled={isPending}
                      aria-pressed={isFav}
                      aria-label={
                        isFav
                          ? `Poista ${item.organizerName} suosikeista`
                          : `Merkitse ${item.organizerName} suosikiksi`
                      }
                      onClick={() =>
                        handleToggleFavoriteClick({
                          organizerKey: item.organizerKey,
                          organizerName: item.organizerName,
                          organizerKind: item.organizerKind,
                          municipality: item.municipality,
                          isCurrentlyFavorite: isFav,
                        })
                      }
                      className={`inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xl border transition disabled:cursor-wait disabled:opacity-60 ${
                        isFav
                          ? 'border-[#2F5D50] bg-[#2F5D50] text-white'
                          : 'border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-ink-muted)] hover:border-[#9E4B16] hover:text-[#9E4B16]'
                      }`}
                    >
                      <Star
                        aria-hidden="true"
                        size={16}
                        strokeWidth={2}
                        className={isFav ? 'fill-current' : ''}
                      />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
