'use client'

import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import {
  Baby,
  Backpack,
  Headphones,
  MapPin,
  SlidersHorizontal,
  Star,
  ToyBrick,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'
import {
  resolveEventOrganizer,
  type ResolvedEventOrganizer,
} from '@/lib/akocoreproto-antigravity/organizers-directory'
import { EventCard, type SharedEventCardRecord } from './EventCard'
import { DEFAULT_PKS_COORDS, resolveCoordsTuple } from '@/lib/perhepiiri/mapGeoResolver'
import { getPksCityFilterLabel } from '@/lib/perhepiiri/pksAreas'
import { PksMapView } from './PksMapView'
import { MapPeek } from './MapPeek'
import type { FamilyProfile, UserProfileState } from '@/lib/perhepiiri/protoData'

export type EventAgeQuickFilter = 'all' | '0-1' | '1-3' | '4-6' | '7-12' | '13-18' | 'all-ages'

type EventsTabEvent = SharedEventCardRecord

interface EventsTabPanelProps {
  profile: UserProfileState
  sourceBadge: {
    label: string
    className: string
    dotClass: string
  }
  eventFeedStatus: 'loading' | 'live-api' | 'fallback'
  filteredSortedEvents: EventsTabEvent[]
  baseAreaSortedEventsCount: number
  matchedFamilies: Pick<FamilyProfile, 'attendingEventId' | 'name'>[]
  joinedEventIds: ReadonlySet<string>
  countsByEventId: Readonly<Record<string, number>>
  pendingEventIds: ReadonlySet<string>
  isLoadingParticipations: boolean
  participationError: string | null
  eventAgeFilter: EventAgeQuickFilter
  onEventAgeFilterChange: (filter: EventAgeQuickFilter) => void
  eventSearchQuery: string
  onEventSearchQueryChange: (query: string) => void
  hasActiveQuickEventFilter: boolean
  ignoreDefaultPresetTemp: boolean
  defaultPresetFallback: boolean
  onToggleDefaultPreset: () => void
  onRefreshEvents: () => void
  onClearEventFilters: () => void
  onShowAllEvents: () => void
  onOpenProfileSettings: () => void
  onToggleParticipation: (eventId: string, eventTitle: string, isGoing: boolean) => void
  onOpenEventChat: (eventId: string, eventTitle: string) => void
  onLogSelection: (action: string, detail: string) => void
  onOpenMap: (coords: [number, number], label?: string) => void
  favoriteOrganizerKeys: ReadonlySet<string>
  onlyFavoriteOrganizers: boolean
  onToggleOnlyFavoriteOrganizers: () => void
  onSelectOrganizer: (organizer: ResolvedEventOrganizer) => void
  hideMapPeek?: boolean
}

const EVENT_AGE_QUICK_FILTERS: {
  id: Exclude<EventAgeQuickFilter, 'all'>
  label: string
  icon: LucideIcon
}[] = [
  { id: '0-1', label: '0–1 v', icon: Baby },
  { id: '1-3', label: '1–3 v', icon: Baby },
  { id: '4-6', label: '4–6 v', icon: ToyBrick },
  { id: '7-12', label: '7–12 v', icon: Backpack },
  { id: '13-18', label: '13–18 v', icon: Headphones },
  { id: 'all-ages', label: 'Koko perhe', icon: UsersRound },
]

const EMPTY_MATCHED_FAMILIES: FamilyProfile[] = []
const INITIAL_VISIBLE_EVENTS = 30
const EVENTS_PAGE_INCREMENT = 30

export const EventsTabPanel = memo(function EventsTabPanel({
  profile,
  sourceBadge,
  eventFeedStatus,
  filteredSortedEvents,
  baseAreaSortedEventsCount,
  matchedFamilies,
  joinedEventIds,
  countsByEventId,
  pendingEventIds,
  isLoadingParticipations,
  participationError,
  eventAgeFilter,
  onEventAgeFilterChange,
  eventSearchQuery,
  onEventSearchQueryChange,
  hasActiveQuickEventFilter,
  ignoreDefaultPresetTemp,
  defaultPresetFallback,
  onToggleDefaultPreset,
  onRefreshEvents,
  onClearEventFilters,
  onShowAllEvents,
  onOpenProfileSettings,
  onToggleParticipation,
  onOpenEventChat,
  onLogSelection,
  onOpenMap,
  favoriteOrganizerKeys,
  onlyFavoriteOrganizers,
  onToggleOnlyFavoriteOrganizers,
  onSelectOrganizer,
  hideMapPeek = false,
}: EventsTabPanelProps) {
  const deferredEvents = useDeferredValue(filteredSortedEvents)
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_EVENTS)
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null)

  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_EVENTS)
  }, [deferredEvents])

  const visibleEvents = useMemo(
    () => deferredEvents.slice(0, visibleCount),
    [deferredEvents, visibleCount],
  )
  const remainingCount = Math.max(0, deferredEvents.length - visibleEvents.length)

  const stableAttendingIds = useMemo(() => [...joinedEventIds], [joinedEventIds])
  const homeLat = profile.homeCoords?.[0]
  const homeLon = profile.homeCoords?.[1]
  const stableHomeCoords = useMemo<[number, number]>(
    () => resolveCoordsTuple(profile.homeCoords, DEFAULT_PKS_COORDS),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [homeLat, homeLon],
  )
  const handleExpandMap = useCallback(
    () => onOpenMap(stableHomeCoords, 'events-map-peek'),
    [onOpenMap, stableHomeCoords],
  )

  return (
    <div className="min-w-0 p-4 md:p-6 space-y-3 md:space-y-4">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h2 className="text-sm md:text-base font-bold text-[var(--color-ink)]">
            Tulevat tapahtumat
          </h2>
          <p className="text-[11px] text-[var(--color-ink-muted)]">
            Koti: <strong>{profile.area}</strong> • Suodatin:{' '}
            <strong>{getPksCityFilterLabel(profile.filters.targetCity)}</strong> ≤{' '}
            <strong>{profile.filters.maxDistanceKm} km</strong>
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <div
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${sourceBadge.className}`}
            >
              <span className={`w-2 h-2 rounded-full ${sourceBadge.dotClass}`} />
              <span className="min-w-0 break-words">{sourceBadge.label}</span>
            </div>
            {profile.defaultPreset.enabled && (
              <button
                type="button"
                aria-pressed={!ignoreDefaultPresetTemp}
                aria-label={
                  ignoreDefaultPresetTemp
                    ? 'Oletusrajaus pois käytöstä — klikkaa ottaaksesi käyttöön'
                    : defaultPresetFallback
                      ? 'Oletusrajaus päällä (ei osumia, näytetään alueen tapahtumat) — klikkaa poistaaksesi käytöstä'
                      : 'Oletusrajaus päällä — klikkaa poistaaksesi käytöstä'
                }
                title={
                  ignoreDefaultPresetTemp
                    ? 'Oletusrajaus pois käytöstä (klikkaa päälle)'
                    : defaultPresetFallback
                      ? 'Oletusrajaus ei löytänyt osumia — näytetään alueen tapahtumat'
                      : 'Oletusrajaus päällä (klikkaa pois)'
                }
                onClick={onToggleDefaultPreset}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold leading-snug transition-colors ${
                  ignoreDefaultPresetTemp
                    ? 'border-[var(--color-border)]/80 bg-[var(--color-bg)] text-[var(--color-ink-muted)] hover:border-[var(--color-border)] hover:text-[var(--color-ink)]'
                    : 'border-[#2F5D50]/65 bg-[var(--color-accent-soft)] text-[var(--color-on-accent-soft)] hover:brightness-95'
                }`}
              >
                <SlidersHorizontal aria-hidden="true" size={13} strokeWidth={2} className="shrink-0" />
                <span>Oletusrajaus</span>
              </button>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-xs text-slate-500">
            {filteredSortedEvents.length}/{baseAreaSortedEventsCount}
          </span>
          <button
            type="button"
            disabled={eventFeedStatus === 'loading'}
            onClick={onRefreshEvents}
            className="min-h-11 px-3 py-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] hover:bg-[var(--color-bg)] text-[var(--color-ink)] text-xs font-semibold transition-colors disabled:opacity-50"
          >
            {eventFeedStatus === 'loading' ? '↻ Ladataan...' : '↻ Päivitä'}
          </button>
        </div>
      </div>

      {participationError && (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
        >
          {participationError}
        </p>
      )}

      <div className="bg-[var(--color-surface)] rounded-3xl p-3 border border-[var(--color-border)] shadow-xs">
        <div className="flex min-w-0 flex-col md:flex-row md:items-center md:justify-between gap-2">
          <div
            className="flex flex-wrap md:flex-nowrap items-center gap-1.5"
            role="group"
            aria-label="Ikäryhmäsuodatus"
          >
            {EVENT_AGE_QUICK_FILTERS.map((item) => {
              const active = eventAgeFilter === item.id
              const FilterIcon = item.icon
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    const nextFilter: EventAgeQuickFilter = active ? 'all' : item.id
                    onEventAgeFilterChange(nextFilter)
                    onLogSelection('EVENTS_AGE_FILTER', nextFilter)
                  }}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold leading-snug whitespace-nowrap transition-colors ${
                    active
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent)] shadow-xs'
                      : 'border-[var(--color-border)]/80 bg-[var(--color-bg)] text-[var(--color-ink-muted)] hover:border-[var(--color-border)] hover:text-[var(--color-ink)]'
                  }`}
                >
                  <FilterIcon
                    aria-hidden="true"
                    size={15}
                    strokeWidth={2}
                    className={
                      active ? 'shrink-0 text-white' : 'shrink-0 text-[var(--color-ink-muted)]'
                    }
                  />
                  <span>{item.label}</span>
                </button>
              )
            })}
            {favoriteOrganizerKeys.size > 0 && (
              <button
                type="button"
                aria-pressed={onlyFavoriteOrganizers}
                onClick={onToggleOnlyFavoriteOrganizers}
                className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  onlyFavoriteOrganizers
                    ? 'border-[#2F5D50] bg-[#2F5D50] text-white'
                    : 'border-[#2F5D50]/45 bg-[#E7F1EF] text-[#1A3C34] hover:brightness-95'
                }`}
              >
                <Star
                  aria-hidden="true"
                  size={14}
                  strokeWidth={2}
                  className={onlyFavoriteOrganizers ? 'fill-white text-white' : 'fill-[#2F5D50] text-[#2F5D50]'}
                />
                <span>Suosikkijärjestäjät ({favoriteOrganizerKeys.size})</span>
              </button>
            )}
          </div>

          <div className="flex min-w-0 w-full md:w-auto md:flex-1 md:max-w-[230px] items-center gap-1.5">
            <input
              type="search"
              value={eventSearchQuery}
              onChange={(e) => onEventSearchQueryChange(e.target.value)}
              placeholder="Hae tapahtumaa tai paikkaa..."
              aria-label="Hae tapahtumaa tai paikkaa"
              className="w-full min-w-0 flex-1 min-h-10 px-3 py-1.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] focus:bg-[var(--color-surface-strong)] text-xs text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus:border-[var(--color-accent)]"
            />
            {hasActiveQuickEventFilter && (
              <button
                type="button"
                onClick={onClearEventFilters}
                className="min-h-10 px-2.5 py-1.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] hover:bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)] shrink-0"
                title="Tyhjennä ikä- ja hakusuodatin"
              >
                Tyhjennä
              </button>
            )}
          </div>
        </div>
      </div>

      {!hideMapPeek && (
        <MapPeek
          label="Löydä"
          itemCount={filteredSortedEvents.length}
          onExpand={handleExpandMap}
        >
          <PksMapView
            events={deferredEvents}
            attendingIds={stableAttendingIds}
            matchedFamilies={EMPTY_MATCHED_FAMILIES}
            homeCoords={stableHomeCoords}
            homeLabel={`${profile.area}, ${profile.homeCity}`}
            familyName={profile.familyName}
            shareEventsWithMatches={false}
            showCloseRelativesInMatches={false}
            focusCoords={null}
            onResetBounds={handleExpandMap}
            previewOnly
          />
        </MapPeek>
      )}

      {filteredSortedEvents.length === 0 ? (
        <div className="bg-[var(--color-surface)] rounded-3xl p-7 text-center border border-[var(--color-border)] space-y-3">
          <MapPin aria-hidden="true" className="mx-auto h-7 w-7 text-[#9E4B16]" strokeWidth={2} />
          <h3 className="font-bold text-sm text-slate-900">
            Ei tapahtumia valituilla suodattimilla
          </h3>
          <p className="text-xs text-slate-500">
            Tapahtumia ei löytynyt tämän alueen ja suodattimien yhdistelmällä. Demosyötteen määrä
            vaihtelee; kokeile laajentaa ikäryhmää tai sädettä tai keskeyttää oletusrajaus.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {profile.defaultPreset.enabled && !ignoreDefaultPresetTemp && (
              <button
                type="button"
                onClick={onShowAllEvents}
                className="min-h-11 px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent)] text-xs font-bold hover:brightness-110"
              >
                Näytä kaikki {profile.filters.maxDistanceKm} km:n säteellä
              </button>
            )}
            <button
              type="button"
              onClick={onOpenProfileSettings}
              className="min-h-11 px-4 py-2 rounded-xl bg-[var(--color-ink)] text-white text-xs font-bold hover:opacity-90"
            >
              Muokkaa oletusrajauksia
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
        <div className="grid min-w-0 grid-cols-1 md:grid-cols-2 gap-2.5 items-stretch">
          {visibleEvents.map((evt) => {
            const isExpanded = expandedEventId === evt.id
            const isGoing = joinedEventIds.has(evt.id)
            const participantCount = Object.hasOwn(countsByEventId, evt.id)
              ? countsByEventId[evt.id]
              : undefined
            const matchedGoing = profile.privacy.shareEventsWithMatches
              ? matchedFamilies.filter((f) => f.attendingEventId === evt.id)
              : []
            const resolvedOrg = resolveEventOrganizer(evt)
            const isFavoriteOrganizer = resolvedOrg
              ? favoriteOrganizerKeys.has(resolvedOrg.organizerKey)
              : false

            return (
              <EventCard
                key={evt.id}
                event={evt}
                detailsIdPrefix="home-event-details"
                isExpanded={isExpanded}
                isGoing={isGoing}
                isPendingParticipation={pendingEventIds.has(evt.id)}
                participantCount={participantCount}
                isLoadingParticipations={isLoadingParticipations}
                matchedGoing={matchedGoing}
                isFavoriteOrganizer={isFavoriteOrganizer}
                onToggleExpand={() =>
                  setExpandedEventId((current) => (current === evt.id ? null : evt.id))
                }
                onSelectOrganizer={onSelectOrganizer}
                onToggleParticipation={() => onToggleParticipation(evt.id, evt.title, isGoing)}
                onOpenEventChat={() => onOpenEventChat(evt.id, evt.title)}
                onOpenMap={() => onOpenMap(evt.coords, evt.id)}
                onCalendarClick={() => onLogSelection('GCAL_EXPORT', evt.id)}
              />
            )
          })}
        </div>
        {remainingCount > 0 && (
          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + EVENTS_PAGE_INCREMENT)}
              className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-xs font-semibold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-bg)]"
            >
              Näytä lisää tapahtumia (+{Math.min(EVENTS_PAGE_INCREMENT, remainingCount)} /{' '}
              {remainingCount} jäljellä)
            </button>
          </div>
        )}
        </div>
      )}
    </div>
  )
})
