'use client'

import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import {
  CalendarPlus,
  ExternalLink,
  MapPin,
  MessageCircle,
  SlidersHorizontal,
  Tag,
  UserPlus,
  Users,
} from 'lucide-react'
import { buildGoogleCalendarUrl } from './googleCalendar'
import { DEFAULT_PKS_COORDS, resolveCoordsTuple } from './mapGeoResolver'
import { getPksCityFilterLabel } from './pksAreas'
import { PksMapView } from './PksMapView'
import { MapPeek } from './MapPeek'
import type { FamilyEvent, FamilyProfile, UserProfileState } from './protoData'

export type EventAgeQuickFilter = 'all' | '0-3' | '4-6' | '7-12' | 'all-ages'

type EventsTabEvent = FamilyEvent & {
  district?: string
  hasExactCoords: boolean
  distanceKm: number
}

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
}

const EVENT_AGE_QUICK_FILTERS: { id: EventAgeQuickFilter; label: string }[] = [
  { id: 'all', label: 'Kaikki iät' },
  { id: '0-3', label: '0–3 v' },
  { id: '4-6', label: '4–6 v' },
  { id: '7-12', label: '7–12 v' },
  { id: 'all-ages', label: 'Koko perhe' },
]

const FI_MONTH_SHORT = [
  'tammi',
  'helmi',
  'maalis',
  'huhti',
  'touko',
  'kesä',
  'heinä',
  'elo',
  'syys',
  'loka',
  'marras',
  'joulu',
]

const CANONICAL_EVENT_TAGS = [
  'Vauvat & taaperot',
  'Leikki-ikäiset',
  'Kouluikäiset & perheet',
  'Kaikenikäisille / Perheet',
  'Liikunta & ulkoilu',
  'Kulttuuri & askartelu',
  'Maksuton',
] as const

// Vain visuaalinen apuri: poimii päivän ja kuukauden tapahtuman aikatekstistä
// (esim. "pe 27.11. klo 17.00"), jotta kortin reunaan saadaan päivämääräblokki.
// Alkuperäinen aikateksti näytetään silti aina myös tekstinä.
function parseEventDateLabel(time: string): { day: string; month: string } | null {
  const m = time.match(/(\d{1,2})\.(\d{1,2})\./)
  if (!m) return null
  const month = FI_MONTH_SHORT[Number(m[2]) - 1]
  return month ? { day: m[1], month } : null
}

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
}: EventsTabPanelProps) {
  const deferredEvents = useDeferredValue(filteredSortedEvents)
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_EVENTS)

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

      <div className="bg-[var(--color-surface)] rounded-3xl p-3 border border-[var(--color-border)] shadow-xs space-y-2.5">
        <div className="flex min-w-0 flex-col md:flex-row md:items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {EVENT_AGE_QUICK_FILTERS.map((item) => {
              const active = eventAgeFilter === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onEventAgeFilterChange(item.id)
                    onLogSelection('EVENTS_AGE_FILTER', item.id)
                  }}
                  className={`min-h-11 px-3 py-1 rounded-full text-[11px] font-bold transition-colors ${
                    active
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)] shadow-xs'
                      : 'bg-[var(--color-surface)] text-[var(--color-ink-muted)] border border-[var(--color-border)] hover:bg-[var(--color-bg)]'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <input
              type="search"
              value={eventSearchQuery}
              onChange={(e) => onEventSearchQueryChange(e.target.value)}
              placeholder="Hae tapahtumaa tai paikkaa..."
              aria-label="Hae tapahtumaa tai paikkaa"
              className="w-full min-w-0 flex-1 md:w-52 min-h-11 px-3 py-1.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] focus:bg-[var(--color-surface-strong)] text-xs text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus:border-[var(--color-accent)]"
            />
            {hasActiveQuickEventFilter && (
              <button
                type="button"
                onClick={onClearEventFilters}
                className="min-h-11 px-3 py-1.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] hover:bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)] shrink-0"
                title="Tyhjennä ikä- ja hakusuodatin"
              >
                Tyhjennä
              </button>
            )}
          </div>
        </div>
      </div>

      <MapPeek
        label="Tapahtumakartta"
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

      {filteredSortedEvents.length === 0 ? (
        <div className="bg-[var(--color-surface)] rounded-3xl p-7 text-center border border-[var(--color-border)] space-y-3">
          <p className="text-2xl">📍</p>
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
        <div className="grid min-w-0 grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
          {visibleEvents.map((evt) => {
            const isGoing = joinedEventIds.has(evt.id)
            const dateLabel = parseEventDateLabel(evt.time)
            const isFreeEvent = evt.price.trim().toLowerCase().includes('maksuton')
            const participantCount = Object.hasOwn(countsByEventId, evt.id)
              ? countsByEventId[evt.id]
              : undefined
            const visibleParticipantCount =
              isLoadingParticipations && participantCount === undefined
                ? '…'
                : (participantCount ?? 0)
            const matchedGoing = profile.privacy.shareEventsWithMatches
              ? matchedFamilies.filter((f) => f.attendingEventId === evt.id)
              : []
            const gcalUrl = buildGoogleCalendarUrl(evt)
            const ParticipationIcon = isGoing ? Users : UserPlus

            return (
              <div
                key={evt.id}
                className="min-w-0 bg-[var(--color-surface)] rounded-3xl p-4 border border-[var(--color-border)] flex items-start gap-3 [content-visibility:auto] [contain-intrinsic-size:220px]"
              >
                {dateLabel && (
                  <div
                    aria-hidden="true"
                    className="shrink-0 w-12 min-h-[72px] rounded-2xl border border-[#9E4B16]/40 bg-[var(--color-accent-soft)] text-[var(--color-ink)] flex flex-col items-center justify-center gap-1.5 py-2"
                  >
                    <span className="text-[11px] font-normal uppercase tracking-[0.1em] leading-none">
                      {dateLabel.month}
                    </span>
                    <span className="[font-family:var(--font-date-numeral)] text-2xl font-semibold leading-none">
                      {dateLabel.day}
                    </span>
                  </div>
                )}
                <div className="flex-1 min-w-0 flex flex-col justify-between space-y-2.5">
                <div className="space-y-2">
                  <div className="flex min-w-0 flex-wrap justify-between items-start gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-[var(--color-ink-muted)] uppercase">
                          {evt.district ? `${evt.district} (${evt.city})` : evt.city} •{' '}
                          {evt.hasExactCoords ? '' : '~'}
                          {evt.distanceKm} km kotoa
                        </span>
                        <span
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--color-border)] bg-[var(--color-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--color-ink)]"
                        >
                          <Users aria-hidden="true" className="h-3 w-3" strokeWidth={2} />
                          {evt.ageGroup || 'Kaikki ikäryhmät'}
                        </span>
                      </div>
                      <h3 className="min-w-0 break-words text-sm font-semibold leading-snug text-[var(--color-ink)]">
                        {evt.title}
                      </h3>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 px-2 py-0.5 rounded-full border bg-[var(--color-bg)] text-[11px] ${
                        isFreeEvent
                          ? 'border-[#2F5D50] font-semibold text-[#2F5D50]'
                          : 'border-[var(--color-border)] font-medium text-[var(--color-ink-muted)]'
                      }`}
                    >
                      {isFreeEvent && <Tag aria-hidden="true" className="h-3 w-3" strokeWidth={2} />}
                      {evt.price}
                    </span>
                  </div>

                  <p className="text-xs text-[var(--color-ink-muted)]">
                    📍 {evt.venue || evt.city} <br />🕒 {evt.time}
                  </p>

                  {evt.description && (
                    <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">
                      {evt.description}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-1.5" aria-label="Tapahtuman kanoniset tägit">
                    {[...(evt.tags ?? []), ...(evt.keywords ?? [])]
                      .filter((tag, index, tags) =>
                        CANONICAL_EVENT_TAGS.includes(
                          tag as (typeof CANONICAL_EVENT_TAGS)[number],
                        ) &&
                        tags.indexOf(tag) === index,
                      )
                      .map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center rounded-full border border-[var(--color-border)] bg-[var(--color-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--color-ink)]"
                        >
                          {tag}
                        </span>
                      ))}
                  </div>

                  {matchedGoing.length > 0 && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-[var(--color-accent-soft)] border border-[var(--color-border)] text-xs text-[var(--color-ink)]">
                      🤝 Mukana osumistasi:{' '}
                      <strong>{matchedGoing.map((m) => m.name).join(', ')}</strong>
                    </div>
                  )}
                </div>

                <div className="pt-1 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={pendingEventIds.has(evt.id)}
                    aria-pressed={isGoing}
                    onClick={() => onToggleParticipation(evt.id, evt.title, isGoing)}
                    aria-label={`${isGoing ? 'Poista ilmoittautuminen' : 'Ilmoittaudu mukaan'}: ${evt.title}. Osallistujia: ${visibleParticipantCount}`}
                    title={
                      pendingEventIds.has(evt.id)
                        ? 'Ilmoittautumista tallennetaan'
                        : isGoing
                          ? 'Poista ilmoittautuminen tapahtumaan'
                          : 'Ilmoittaudu tapahtumaan'
                    }
                    className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl p-2 transition-colors disabled:cursor-wait disabled:opacity-60 ${
                      isGoing
                        ? 'bg-[var(--color-accent-soft)] text-[var(--color-ink)] border border-[#2F5D50]'
                        : 'bg-[var(--color-accent)] text-[var(--color-on-accent)] hover:brightness-110'
                    }`}
                  >
                    <ParticipationIcon aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenEventChat(evt.id, evt.title)}
                    aria-label={`Avaa tapahtumakeskustelu: ${evt.title}`}
                    title="Keskustele tapahtumaan menossa olevien kanssa (anonyymi oletuksena)"
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[var(--color-carmine)] bg-[var(--color-carmine)] p-2 text-white transition-colors hover:brightness-95"
                  >
                    <MessageCircle aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
                  </button>
                  <a
                    href={gcalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onLogSelection('GCAL_EXPORT', evt.id)}
                    aria-label="Lisää tapahtuma Google Kalenteriin"
                    title="Lisää tapahtuma Google Kalenteriin"
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-2 text-[var(--color-ink)] transition-colors hover:bg-[var(--color-bg)]"
                  >
                    <CalendarPlus aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
                  </a>
                  <button
                    type="button"
                    onClick={() => onOpenMap(evt.coords, evt.id)}
                    aria-label={`Avaa tapahtuman sijainti kartalla: ${evt.title}`}
                    title="Avaa tapahtuman sijainti kartalla"
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-2 text-[var(--color-ink)] transition-colors hover:bg-[var(--color-bg)]"
                  >
                    <MapPin aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
                  </button>
                  {evt.url && (
                    <a
                      href={evt.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Lisätiedot tapahtumasta: ${evt.title}`}
                      title="Avaa tapahtuman lisätiedot"
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-2 text-[var(--color-ink)] transition-colors hover:bg-[var(--color-bg)]"
                    >
                      <ExternalLink aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
                    </a>
                  )}
                </div>
                </div>
              </div>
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
