'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  Building2,
  CalendarDays,
  ExternalLink,
  Landmark,
  MapPin,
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
  const [showAllParishes, setShowAllParishes] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  useEffect(() => {
    setShowAllParishes(false)
  }, [organizer?.organizerKey, isOpen])

  // Compute live event counts per organizerKey from already-loaded events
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
      (parish) => parish.distanceKm !== null && parish.distanceKm !== undefined && parish.distanceKm <= maxDistanceKm,
    )
  }, [serverNearbyParishes, allParishesList, maxDistanceKm, liveEventsByOrganizerKey, favoriteKeys])

  if (!isOpen || !organizer) return null

  const isSelectedFavorite = favoriteKeys.has(organizer.organizerKey)
  const isSelectedPending = pendingOrganizerKey === organizer.organizerKey
  const matchingParishEntry = allParishesList.find((p) => p.organizerKey === organizer.organizerKey)
  const selectedEvents = liveEventsByOrganizerKey.get(organizer.organizerKey) ?? []
  const visibleParishes = showAllParishes ? allParishesList : nearbyParishesList
  const OrganizerIcon = organizer.organizerKind === 'seurakunta' ? Landmark : Building2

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="organizer-card-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-2xl sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--color-border)] bg-[var(--color-bg)] px-4 py-3.5 sm:px-5">
          <div className="min-w-0 space-y-1">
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
                  {matchingParishEntry?.district
                    ? `${matchingParishEntry.district} (${organizer.municipality})`
                    : organizer.municipality}
                </span>
              )}
              {matchingParishEntry?.distanceKm !== null &&
                matchingParishEntry?.distanceKm !== undefined && (
                  <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-ink)]">
                    {matchingParishEntry.distanceKm} km
                  </span>
                )}
            </div>
            <h2
              id="organizer-card-modal-title"
              className="truncate text-lg font-bold text-[var(--color-ink)]"
            >
              {organizer.organizerName}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Sulje järjestäjäkortti"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] transition-colors hover:bg-[var(--color-bg)]"
          >
            <X aria-hidden="true" size={18} strokeWidth={2} />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-5">
          {/* Organizer actions & metadata */}
          <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] p-3.5 space-y-3">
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
                matchingParishEntry?.lat !== null &&
                matchingParishEntry?.lat !== undefined &&
                matchingParishEntry?.lon !== null &&
                matchingParishEntry?.lon !== undefined && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenMap(
                        [matchingParishEntry.lat as number, matchingParishEntry.lon as number],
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
          </div>

          {/* Upcoming events by this organizer */}
          <section aria-labelledby="organizer-events-heading" className="space-y-2">
            <h3
              id="organizer-events-heading"
              className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--color-ink-muted)]"
            >
              <CalendarDays aria-hidden="true" size={14} strokeWidth={2} />
              Tulevat tapahtumat ({selectedEvents.length})
            </h3>
            {selectedEvents.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-[var(--color-border)] bg-[var(--color-bg)] px-3.5 py-3 text-xs text-[var(--color-ink-muted)]">
                Tällä hetkellä syötteessä ei näy tulevia tapahtumia suoraan tälle järjestäjälle.
                Voit silti merkitä järjestäjän suosikiksi, jotta sen tulevat tapahtumat korostuvat.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {selectedEvents.slice(0, 5).map((evt) => (
                  <li
                    key={evt.id}
                    className="flex items-start justify-between gap-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5 text-xs"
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
          </section>

          {/* Distance-filtered nearby parishes list */}
          <section aria-labelledby="nearby-parishes-heading" className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3
                  id="nearby-parishes-heading"
                  className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--color-ink)]"
                >
                  <Landmark aria-hidden="true" size={14} strokeWidth={2} className="text-[#2F5D50]" />
                  Lähiseurakunnat ({showAllParishes ? 'koko Pääkaupunkiseutu' : `≤ ${maxDistanceKm} km`})
                </h3>
                <p className="mt-0.5 text-[11px] text-[var(--color-ink-muted)]">
                  Etäisyys kotisijainnista: <strong>{homeAreaLabel}</strong> ({nearbyParishesList.length}{' '}
                  seurakuntaa rajauksessa)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAllParishes((prev) => !prev)}
                className="inline-flex min-h-9 items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface)]"
              >
                {showAllParishes
                  ? `Rajaa ≤ ${maxDistanceKm} km (${nearbyParishesList.length})`
                  : `Näytä kaikki (${allParishesList.length})`}
              </button>
            </div>

            {visibleParishes.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--color-border)] bg-[var(--color-bg)] p-3.5 text-xs text-[var(--color-ink-muted)]">
                Yhtään seurakuntaa ei löytynyt {maxDistanceKm} km säteellä kotisijainnistasi.{' '}
                <button
                  type="button"
                  onClick={() => setShowAllParishes(true)}
                  className="font-bold text-[#2F5D50] underline underline-offset-2"
                >
                  Näytä kaikki Pääkaupunkiseudun seurakunnat
                </button>
              </div>
            ) : (
              <ul className="space-y-1.5">
                {visibleParishes.map((parish) => {
                  const isFav = favoriteKeys.has(parish.organizerKey)
                  const isCurrent = parish.organizerKey === organizer.organizerKey
                  const isPending = pendingOrganizerKey === parish.organizerKey
                  return (
                    <li
                      key={parish.organizerKey}
                      className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 transition-colors ${
                        isCurrent
                          ? 'border-[#2F5D50] bg-[#E7F1EF]/55'
                          : 'border-[var(--color-border)] bg-[var(--color-surface)] hover:bg-[var(--color-bg)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onSelectOrganizer({
                            organizerKey: parish.organizerKey,
                            organizerName: parish.organizerName,
                            organizerKind: 'seurakunta',
                            municipality: parish.municipality,
                            url: parish.url ?? null,
                          })
                        }
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-xs font-bold text-[var(--color-ink)]">
                            {parish.organizerName}
                          </span>
                          {parish.upcomingEventCount > 0 && (
                            <span className="rounded-full border border-[#2F5D50]/35 bg-[#E7F1EF] px-1.5 py-0.5 text-[10px] font-bold text-[#1A3C34]">
                              {parish.upcomingEventCount} tapahtumaa
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--color-ink-muted)]">
                          {parish.district ? `${parish.district} (${parish.municipality})` : parish.municipality}
                          {parish.distanceKm !== null && parish.distanceKm !== undefined
                            ? ` · ${parish.distanceKm} km`
                            : ''}
                        </p>
                      </button>

                      <button
                        type="button"
                        disabled={isPending}
                        aria-pressed={isFav}
                        aria-label={
                          isFav
                            ? `Poista ${parish.organizerName} suosikeista`
                            : `Merkitse ${parish.organizerName} suosikiksi`
                        }
                        onClick={() =>
                          handleToggleFavoriteClick({
                            organizerKey: parish.organizerKey,
                            organizerName: parish.organizerName,
                            organizerKind: 'seurakunta',
                            municipality: parish.municipality,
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
    </div>
  )
}
