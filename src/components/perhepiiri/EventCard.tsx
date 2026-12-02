'use client'

import { memo } from 'react'
import {
  Building2,
  CalendarPlus,
  ChevronDown,
  ClipboardCheck,
  DoorOpen,
  ExternalLink,
  Landmark,
  MapPin,
  MessageCircle,
  Star,
  Tag,
  UserPlus,
  Users,
} from 'lucide-react'
import {
  resolveEventOrganizer,
  type ResolvedEventOrganizer,
} from '@/lib/akocoreproto-antigravity/organizers-directory'
import { buildGoogleCalendarUrl } from '@/lib/perhepiiri/googleCalendar'
import type { FamilyEvent, FamilyProfile } from '@/lib/perhepiiri/protoData'

export type SharedEventCardRecord = FamilyEvent & {
  district?: string
  hasExactCoords: boolean
  distanceKm: number
  startDate?: string
}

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
  'Vauvat (0–1v)',
  'Taaperot (1–3v)',
  'Vauvat & taaperot',
  'Leikki-ikäiset',
  'Kouluikäiset & perheet',
  'Kaikenikäisille / Perheet',
  'Liikunta & ulkoilu',
  'Kulttuuri & askartelu',
  'Maksuton',
] as const

export function parseEventDateLabel(
  time: string,
  startDate?: string,
): { day: string; month: string } | null {
  const m = time.match(/(\d{1,2})\.(\d{1,2})\./)
  if (m) {
    const month = FI_MONTH_SHORT[Number(m[2]) - 1]
    if (month) return { day: m[1], month }
  }
  if (startDate) {
    const parsed = new Date(startDate)
    if (!Number.isNaN(parsed.getTime())) {
      const month = FI_MONTH_SHORT[parsed.getMonth()]
      if (month) return { day: String(parsed.getDate()), month }
    }
  }
  return null
}

export interface EventCardProps {
  event: SharedEventCardRecord
  detailsIdPrefix: string
  isExpanded: boolean
  isGoing: boolean
  isPendingParticipation?: boolean
  participantCount?: number
  isLoadingParticipations?: boolean
  matchedGoing?: Pick<FamilyProfile, 'name'>[]
  isFavoriteOrganizer?: boolean
  articleRef?: (element: HTMLElement | null) => void
  onToggleExpand: () => void
  onSelectOrganizer?: (organizer: ResolvedEventOrganizer) => void
  onToggleParticipation?: () => void
  onOpenEventChat?: () => void
  onOpenMap?: () => void
  onCalendarClick?: () => void
  mapButtonTitle?: string
  mapButtonAriaLabel?: string
}

export const EventCard = memo(function EventCard({
  event,
  detailsIdPrefix,
  isExpanded,
  isGoing,
  isPendingParticipation = false,
  participantCount,
  isLoadingParticipations = false,
  matchedGoing = [],
  isFavoriteOrganizer = false,
  articleRef,
  onToggleExpand,
  onSelectOrganizer,
  onToggleParticipation,
  onOpenEventChat,
  onOpenMap,
  onCalendarClick,
  mapButtonTitle = 'Näytä tapahtuma Löydä-näkymässä',
  mapButtonAriaLabel,
}: EventCardProps) {
  const dateLabel = parseEventDateLabel(event.time, event.startDate)
  const isFreeEvent = event.price.trim().toLowerCase().includes('maksuton')
  const eventDetailsId = `${detailsIdPrefix}-${encodeURIComponent(event.id)}`
  const visibleParticipantCount =
    isLoadingParticipations && participantCount === undefined ? '…' : (participantCount ?? 0)
  const gcalUrl = buildGoogleCalendarUrl(event)
  const ParticipationIcon = isGoing ? Users : UserPlus
  const resolvedOrganizer = resolveEventOrganizer(event)
  const OrganizerIcon =
    resolvedOrganizer?.organizerKind === 'seurakunta' ? Landmark : Building2
  const venueDisplay = (event.venue || event.city || '').trim()
  const isInlineVenueOrganizerSource =
    event.source === 'linked-events' ||
    event.source === 'seurakunnat' ||
    event.source === 'karo-eventpulse'
  const normalizeCompareLabel = (value: string) =>
    value.trim().toLowerCase().replace(/\s+/g, ' ')
  const isVenueOneToOneWithOrganizer = Boolean(
    resolvedOrganizer &&
      onSelectOrganizer &&
      isInlineVenueOrganizerSource &&
      venueDisplay &&
      normalizeCompareLabel(venueDisplay) ===
        normalizeCompareLabel(resolvedOrganizer.organizerName),
  )

  const canonicalTags = [...(event.tags ?? []), ...(event.keywords ?? [])].filter(
    (tag, index, tags) =>
      CANONICAL_EVENT_TAGS.includes(tag as (typeof CANONICAL_EVENT_TAGS)[number]) &&
      tags.indexOf(tag) === index,
  )

  return (
    <article
      ref={articleRef}
      className={`flex h-full min-w-0 items-start gap-2 rounded-2xl border bg-[var(--color-surface)] p-3 transition-colors ${
        isExpanded ? 'border-[#2F5D50] shadow-sm' : 'border-[var(--color-border)]'
      }`}
    >
      {dateLabel && (
        <div
          aria-hidden="true"
          className="flex min-h-12 w-10 shrink-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border border-[#9E4B16]/40 bg-[var(--color-accent-soft)] px-1 py-1 text-[var(--color-ink)]"
        >
          <span className="text-[10px] font-semibold uppercase leading-none">
            {dateLabel.month}
          </span>
          <span className="[font-family:var(--font-date-numeral)] text-base font-semibold leading-none">
            {dateLabel.day}
          </span>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-controls={eventDetailsId}
          onClick={onToggleExpand}
          className="flex min-h-11 w-full min-w-0 items-start gap-2 text-left"
        >
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px] font-semibold text-[var(--color-ink-muted)]">
              <span className="break-words">
                {event.district ? `${event.district} (${event.city})` : event.city}
              </span>
              <span>
                {event.hasExactCoords ? '' : '~'}
                {event.distanceKm} km
              </span>
              {event.ageGroup && (
                <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-bg)] px-2 py-0.5 text-[var(--color-ink)]">
                  {event.ageGroup}
                </span>
              )}
              {event.price.trim() && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold ${
                    isFreeEvent
                      ? 'border-[#2F5D50] bg-[var(--color-bg)] text-[#2F5D50]'
                      : 'border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-ink)]'
                  }`}
                >
                  {isFreeEvent && <Tag aria-hidden="true" className="h-3 w-3" strokeWidth={2} />}
                  {event.price}
                </span>
              )}
              {event.registrationStatus === 'drop-in' && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#2F5D50]/50 bg-[#E7F1EF] px-2 py-0.5 font-semibold text-[#1A3C34]">
                  <DoorOpen aria-hidden="true" className="h-3 w-3 shrink-0" strokeWidth={2} />
                  Avoin · ei ilmoittautumista
                </span>
              )}
              {event.registrationStatus === 'registration-required' && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#B45309]/50 bg-amber-50 px-2 py-0.5 font-semibold text-[#78350F]">
                  <ClipboardCheck aria-hidden="true" className="h-3 w-3 shrink-0" strokeWidth={2} />
                  Ilmoittautuminen vaaditaan
                </span>
              )}
            </span>
            <span className="mt-1 block min-w-0 break-words text-sm font-semibold leading-snug text-[var(--color-ink)]">
              {event.title}
            </span>
            {!isVenueOneToOneWithOrganizer && (
              <span className="mt-1 block min-w-0 break-words text-[11px] text-[var(--color-ink-muted)]">
                {venueDisplay} • {event.time}
              </span>
            )}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`mt-1 h-4 w-4 shrink-0 transition-transform ${
              isExpanded ? 'rotate-180' : ''
            }`}
            strokeWidth={2}
          />
        </button>

        {isVenueOneToOneWithOrganizer && resolvedOrganizer && onSelectOrganizer && (
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[var(--color-ink-muted)]">
            <button
              type="button"
              onClick={() => onSelectOrganizer(resolvedOrganizer)}
              aria-label={`Avaa järjestäjäkortti: ${resolvedOrganizer.organizerName}`}
              className={`inline-flex max-w-full items-center gap-1 font-semibold underline decoration-[var(--color-border)] underline-offset-2 transition-colors ${
                isFavoriteOrganizer
                  ? 'text-[#1A3C34] decoration-[#2F5D50]/60 hover:text-[#2F5D50]'
                  : 'text-[var(--color-ink)] hover:text-[#9E4B16] hover:decoration-[#9E4B16]'
              }`}
            >
              <OrganizerIcon aria-hidden="true" className="h-3 w-3 shrink-0" strokeWidth={2} />
              <span className="break-words text-left">{venueDisplay}</span>
              {isFavoriteOrganizer && (
                <Star
                  aria-label="Suosikkijärjestäjä"
                  className="h-3 w-3 shrink-0 fill-[#2F5D50] text-[#2F5D50]"
                  strokeWidth={2}
                />
              )}
            </button>
            <span aria-hidden="true">•</span>
            <span>{event.time}</span>
          </div>
        )}

        {!isVenueOneToOneWithOrganizer && resolvedOrganizer && onSelectOrganizer && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSelectOrganizer(resolvedOrganizer)}
              aria-label={`Avaa järjestäjäkortti: ${resolvedOrganizer.organizerName}`}
              className={`inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                isFavoriteOrganizer
                  ? 'border-[#2F5D50] bg-[#E7F1EF] text-[#1A3C34] hover:brightness-95'
                  : 'border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-ink)] hover:border-[#9E4B16] hover:text-[#9E4B16]'
              }`}
            >
              <OrganizerIcon aria-hidden="true" className="h-3 w-3 shrink-0" strokeWidth={2} />
              <span className="truncate">{resolvedOrganizer.organizerName}</span>
              {isFavoriteOrganizer && (
                <Star
                  aria-label="Suosikkijärjestäjä"
                  className="h-3 w-3 shrink-0 fill-[#2F5D50] text-[#2F5D50]"
                  strokeWidth={2}
                />
              )}
            </button>
          </div>
        )}

        <div
          id={eventDetailsId}
          hidden={!isExpanded}
          className="mt-2 min-w-0 space-y-2 border-t border-[var(--color-border)] pt-2"
        >
          {event.description && (
            <p className="min-w-0 break-words text-xs leading-relaxed text-[var(--color-ink-muted)]">
              {event.description}
            </p>
          )}

          {canonicalTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5" aria-label="Tapahtuman kanoniset tägit">
              {canonicalTags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center rounded-full border border-[var(--color-border)] bg-[var(--color-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-ink)]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          {matchedGoing.length > 0 && (
            <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-accent-soft)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]">
              Mukana osumistasi: <strong>{matchedGoing.map((m) => m.name).join(', ')}</strong>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {onToggleParticipation && (
              <button
                type="button"
                disabled={isPendingParticipation}
                aria-pressed={isGoing}
                onClick={onToggleParticipation}
                aria-label={`${isGoing ? 'Poista ilmoittautuminen' : 'Ilmoittaudu mukaan'}: ${event.title}. Osallistujia: ${visibleParticipantCount}`}
                title={
                  isPendingParticipation
                    ? 'Ilmoittautumista tallennetaan'
                    : isGoing
                      ? 'Poista ilmoittautuminen tapahtumaan'
                      : 'Ilmoittaudu tapahtumaan'
                }
                className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl p-2 transition-colors disabled:cursor-wait disabled:opacity-60 ${
                  isGoing
                    ? 'border border-[#2F5D50] bg-[var(--color-accent-soft)] text-[var(--color-ink)]'
                    : 'bg-[var(--color-accent)] text-[var(--color-on-accent)] hover:brightness-110'
                }`}
              >
                <ParticipationIcon aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
              </button>
            )}
            {onOpenEventChat && (
              <button
                type="button"
                onClick={onOpenEventChat}
                aria-label={`Avaa tapahtumakeskustelu: ${event.title}`}
                title="Keskustele tapahtumaan menossa olevien kanssa (anonyymi oletuksena)"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[var(--color-carmine)] bg-[var(--color-carmine)] p-2 text-white transition-colors hover:brightness-95"
              >
                <MessageCircle aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
              </button>
            )}
            <a
              href={gcalUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onCalendarClick}
              aria-label="Lisää tapahtuma Google Kalenteriin"
              title="Lisää tapahtuma Google Kalenteriin"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-2 text-[var(--color-ink)] transition-colors hover:bg-[var(--color-bg)]"
            >
              <CalendarPlus aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
            </a>
            {onOpenMap && (
              <button
                type="button"
                onClick={onOpenMap}
                aria-label={mapButtonAriaLabel ?? `Näytä tapahtuma Löydä-näkymässä: ${event.title}`}
                title={mapButtonTitle}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-2 text-[var(--color-ink)] transition-colors hover:bg-[var(--color-bg)]"
              >
                <MapPin aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
              </button>
            )}
            {event.url && (
              <a
                href={event.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Lisätiedot tapahtumasta: ${event.title}`}
                title="Avaa tapahtuman lisätiedot"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-2 text-[var(--color-ink)] transition-colors hover:bg-[var(--color-bg)]"
              >
                <ExternalLink aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
              </a>
            )}
          </div>
        </div>
      </div>
    </article>
  )
})
