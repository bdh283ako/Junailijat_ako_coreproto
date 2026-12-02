'use client'

import { memo } from 'react'
import {
  Baby,
  Calendar,
  ChevronDown,
  EyeOff,
  Heart,
  MapPin,
  MessageCircle,
  UserMinus,
  UserRound,
  Users,
} from 'lucide-react'
import type { calcFamilyMatch, FamilyEvent, FamilyProfile } from '@/lib/perhepiiri/protoData'

export type FamilyCardData = FamilyProfile & {
  distanceKm?: number
  likedByMe?: boolean
  isMutualMatch?: boolean
  matchChannelId?: string
  match?: ReturnType<typeof calcFamilyMatch>
}

export interface FamilyCardProps {
  family: FamilyCardData
  variant?: 'compact' | 'detailed'
  mode: 'discover' | 'match' | 'interested' | 'map-select'
  /** Kun true, näytetään tarkempi näkymä (esim. yhteinen tapahtuma, pistejakauma). */
  showDetailedInsights?: boolean
  /** Kun true, kortti laajenee klikkaamalla näyttämään kaikki mätsiperheen tiedot. */
  expandable?: boolean
  isExpanded?: boolean
  onToggleExpand?: () => void
  selected?: boolean
  disabled?: boolean
  commonInterests?: readonly string[]
  sharedEvent?: { title: string; time: string; bothGoing: boolean } | null
  className?: string
  cardRef?: (element: HTMLElement | null) => void
  onSwipe?: (liked: boolean) => void
  onOpenChat?: () => void
  onOpenMap?: () => void
  onSelectCard?: () => void
  onUnmatch?: () => void
}

export const FamilyCard = memo(function FamilyCard({
  family,
  variant = 'compact',
  mode,
  showDetailedInsights = false,
  expandable = false,
  isExpanded = false,
  onToggleExpand,
  selected = false,
  disabled = false,
  commonInterests = [],
  sharedEvent = null,
  className = '',
  cardRef,
  onSwipe,
  onOpenChat,
  onOpenMap,
  onSelectCard,
  onUnmatch,
}: FamilyCardProps) {
  const isCompact = variant === 'compact'
  const detailsOpen = expandable ? isExpanded : showDetailedInsights
  const detailsId = `family-details-${encodeURIComponent(family.id)}`
  const areaLabel = family.area.includes(family.city)
    ? family.area
    : `${family.area}, ${family.city}`
  const distanceLabel =
    typeof family.distanceKm === 'number' ? ` · ${family.distanceKm} km` : ''

  const headerContent = (
    <div className="w-full space-y-2">
      {/* Ylärivi: ikoni + Demo-tägi vasemmalla, osuma-pilleri + nuoli oikealla */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <div
            aria-hidden="true"
            className={`flex shrink-0 items-center justify-center rounded-xl bg-white/15 ${
              isCompact ? 'h-8 w-8' : 'h-10 w-10'
            }`}
          >
            <Users size={isCompact ? 17 : 21} strokeWidth={2} className="text-white" />
          </div>
          {family.isDemo && (
            <span className="rounded-full bg-[#2E211B] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#FAF3EA]">
              Demo
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {family.match ? (
            <span className="whitespace-nowrap rounded-full bg-[#FAF3EA] px-2.5 py-0.5 text-[11px] font-extrabold text-[#2E211B] shadow-xs">
              {family.match.percent} % osuma
            </span>
          ) : family.isMutualMatch ? (
            <span className="whitespace-nowrap rounded-full bg-[#FAF3EA] px-2.5 py-0.5 text-[11px] font-extrabold text-[#2E211B] shadow-xs">
              Osuma
            </span>
          ) : null}
          {expandable && (
            <ChevronDown
              aria-hidden="true"
              size={18}
              strokeWidth={2.2}
              className={`text-white transition-transform ${isExpanded ? 'rotate-180' : ''}`}
            />
          )}
        </div>
      </div>

      {/* Alarivi: täysileveä nimi ja sijainti — sukunimi mahtuu aina yhdelle riville */}
      <div className="min-w-0 text-left">
        <h3
          className={`min-w-0 font-extrabold leading-snug text-white ${
            isCompact ? 'text-base' : 'text-xl sm:text-2xl'
          }`}
        >
          {family.name}
        </h3>
        <p className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-white/95">
          <MapPin aria-hidden="true" size={12} strokeWidth={2} className="shrink-0" />
          <span className="min-w-0 truncate">
            {areaLabel}
            {distanceLabel}
          </span>
        </p>
      </div>
    </div>
  )

  const headerBgClass =
    mode === 'match'
      ? 'bg-[#2F5D50]'
      : mode === 'interested'
        ? 'bg-[#B45309]'
        : 'bg-[#9E4B16]'

  return (
    <article
      ref={cardRef}
      className={`flex h-full min-w-0 flex-col overflow-hidden rounded-3xl border bg-[var(--color-surface)] shadow-sm transition-colors ${
        selected ? 'border-[#2F5D50] ring-2 ring-[#2F5D50]/25' : 'border-[var(--color-border)]'
      } ${className}`}
    >
      {/* Yläbanneri: discover terrakotta (#9E4B16), Osumat metsänvihreä (#2F5D50), Kiinnostuit meripihka (#B45309) — kaikki WCAG AA */}
      {expandable && onToggleExpand ? (
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-controls={detailsId}
          onClick={onToggleExpand}
          className={`w-full ${headerBgClass} text-left text-white transition-[filter] hover:brightness-95 ${
            isCompact ? 'px-4 py-3.5' : 'px-5 py-4'
          }`}
        >
          {headerContent}
        </button>
      ) : (
        <div
          className={`${headerBgClass} text-white ${isCompact ? 'px-4 py-3.5' : 'px-5 py-4'}`}
        >
          {headerContent}
        </div>
      )}

      {/* Suora sauma headerin ja sisältöosan välillä */}
      <div
        className={`flex min-w-0 flex-1 flex-col bg-[var(--color-surface)] ${
          isCompact ? 'p-4 space-y-2.5' : 'p-5 space-y-3'
        }`}
      >
        <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[var(--color-ink)]">
          <Baby
            aria-hidden="true"
            size={isCompact ? 15 : 16}
            strokeWidth={2}
            className="shrink-0 text-[#9E4B16]"
          />
          <span>Lapset: {family.childrenAges}</span>
        </div>

        {family.bio && (
          <p
            className={`text-[var(--color-ink)] leading-relaxed ${
              !detailsOpen ? 'line-clamp-2 text-xs' : 'text-sm'
            }`}
          >
            {family.bio}
          </p>
        )}

        {family.interests.length > 0 && (
          <div className="flex flex-wrap gap-1.5" aria-label="Perheen kiinnostuksen kohteet">
            {(detailsOpen ? family.interests : family.interests.slice(0, 3)).map((tag) => {
              const isCommon = commonInterests.includes(tag)
              return (
                <span
                  key={tag}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    isCommon
                      ? 'border border-[#2F5D50]/50 bg-[#DCEAE7] text-[#1A3C34]'
                      : 'bg-[#E7F1EF] text-[#1D4039]'
                  }`}
                >
                  {tag}
                  {isCommon ? ' ★' : ''}
                </span>
              )
            })}
          </div>
        )}

        {/* Laajeneva / tarkempi osio mätsiperheen tiedoille asetusrajausten mukaan */}
        <div
          id={detailsId}
          hidden={!detailsOpen}
          className="space-y-2.5 border-t border-[var(--color-border)]/70 pt-2.5"
        >
          {family.parentDisplayName && (
            <p className="flex items-center gap-1.5 text-xs text-[var(--color-ink)]">
              <UserRound
                aria-hidden="true"
                size={14}
                strokeWidth={2}
                className="shrink-0 text-[#2F5D50]"
              />
              <span>
                Vanhempi: <strong>{family.parentDisplayName}</strong>
              </span>
            </p>
          )}

          {family.hasCloseRelatives && family.closeRelativesSummary && (
            <p className="flex items-center gap-1.5 text-xs text-[var(--color-ink)]">
              <Users aria-hidden="true" size={13} strokeWidth={2} className="shrink-0 text-[#2F5D50]" />
              <span>
                Läheiset: <strong>{family.closeRelativesSummary}</strong>
              </span>
            </p>
          )}

          {mode !== 'discover' && (
            <p className="flex items-center gap-1.5 text-xs text-[var(--color-ink-muted)]">
              <MapPin aria-hidden="true" size={13} strokeWidth={2} className="shrink-0" />
              <span>
                {family.sharedExactCoords
                  ? 'Tarkka kotisijainti jaettu sinulle'
                  : `Alueellinen sijainti: ${areaLabel}`}
              </span>
            </p>
          )}

          {sharedEvent && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-[#9CB9B7]/70 bg-[#E7F1EF] px-3 py-2 text-xs text-[#1A3C34]">
              <Calendar
                aria-hidden="true"
                size={16}
                strokeWidth={2}
                className="mt-0.5 shrink-0 text-[#1D4039]"
              />
              <div className="min-w-0">
                <span className="block font-bold text-[#1A3C34]">
                  {sharedEvent.bothGoing ? 'Yhteinen tapahtuma' : 'Menossa tapahtumaan'}
                </span>
                <span className="block text-[#2E211B]">
                  {sharedEvent.title}
                  {sharedEvent.time ? ` · ${sharedEvent.time}` : ''}
                </span>
              </div>
            </div>
          )}

          {family.match && (
            <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-[var(--color-border)]/70 bg-[var(--color-bg)] px-2 py-1.5 text-center text-[10px]">
              <div>
                <div className="font-extrabold text-[#2F5D50]">{family.match.interestsPts}/40</div>
                <div className="text-[var(--color-ink-muted)]">Tägit</div>
              </div>
              <div>
                <div className="font-extrabold text-[#2F5D50]">{family.match.distancePts}/30</div>
                <div className="text-[var(--color-ink-muted)]">Etäisyys</div>
              </div>
              <div>
                <div className="font-extrabold text-[#2F5D50]">{family.match.agePts}/20</div>
                <div className="text-[var(--color-ink-muted)]">Ikäryhmä</div>
              </div>
              <div>
                <div className="font-extrabold text-[#2F5D50]">{family.match.eventPts}/10</div>
                <div className="text-[var(--color-ink-muted)]">Meno</div>
              </div>
            </div>
          )}
        </div>

        <div className="mt-auto pt-1">
          {mode === 'discover' && onSwipe && (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                aria-label={`Piilota ${family.name}`}
                disabled={disabled}
                onClick={() => onSwipe(false)}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-xs sm:text-sm font-bold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-bg)] disabled:cursor-wait disabled:opacity-60"
              >
                <EyeOff aria-hidden="true" size={15} strokeWidth={2.2} />
                <span>Piilota</span>
              </button>
              <button
                type="button"
                aria-label={`${family.likedByMe ? 'Jo kiinnostunut' : 'Verkostoidu'}: ${family.name}`}
                disabled={disabled}
                onClick={() => onSwipe(true)}
                className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl px-3 py-2 text-xs sm:text-sm font-bold shadow-xs transition-[filter] hover:brightness-95 disabled:cursor-wait disabled:opacity-60 ${
                  family.likedByMe
                    ? 'bg-[#2F5D50] text-white'
                    : 'bg-[#9CB9B7] text-[#17302C]'
                }`}
              >
                {family.likedByMe ? (
                  <Heart aria-hidden="true" size={15} strokeWidth={2.2} />
                ) : (
                  <Users aria-hidden="true" size={15} strokeWidth={2.2} />
                )}
                <span>{family.likedByMe ? 'Jo kiinnostunut' : 'Verkostoidu'}</span>
              </button>
            </div>
          )}

          {mode === 'match' && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {onOpenMap && (
                  <button
                    type="button"
                    onClick={onOpenMap}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 text-xs font-bold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface-alt)]"
                  >
                    <MapPin aria-hidden="true" size={14} strokeWidth={2} />
                    <span>Näytä kartalla</span>
                  </button>
                )}
                {onOpenChat && (
                  <button
                    type="button"
                    onClick={onOpenChat}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#9CB9B7] px-3 py-2 text-xs font-bold text-[#17302C] transition-[filter] hover:brightness-95"
                  >
                    <MessageCircle aria-hidden="true" size={14} strokeWidth={2} />
                    <span>Avaa keskustelu</span>
                  </button>
                )}
              </div>
              {onUnmatch && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onUnmatch}
                  title="Peru keskinäinen perhemätsi — tämän jälkeen voit halutessasi piilottaa perheen ehdotuksista"
                  className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--color-ink-muted)] transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800 disabled:cursor-wait disabled:opacity-60"
                >
                  <UserMinus aria-hidden="true" size={13} strokeWidth={2} />
                  <span>Peru osuma</span>
                </button>
              )}
            </div>
          )}

          {mode === 'interested' && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-[#2F5D50]">
                ✓ Kiinnostus lähetetty — odottaa vastausta
              </p>
              {onUnmatch && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onUnmatch}
                  title="Peru lähetetty kiinnostus"
                  className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--color-ink-muted)] transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800 disabled:cursor-wait disabled:opacity-60"
                >
                  <UserMinus aria-hidden="true" size={13} strokeWidth={2} />
                  <span>Peru kiinnostus</span>
                </button>
              )}
            </div>
          )}

          {mode === 'map-select' && onSelectCard && (
            <button
              type="button"
              aria-pressed={selected}
              onClick={onSelectCard}
              className={`inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-bold transition-colors ${
                selected
                  ? 'bg-[#2F5D50] text-white'
                  : 'bg-[#9CB9B7] text-[#17302C] hover:brightness-95'
              }`}
            >
              <MapPin aria-hidden="true" size={14} strokeWidth={2} />
              <span>{selected ? 'Valittu kartalla' : 'Näytä kartalla'}</span>
            </button>
          )}
        </div>
      </div>
    </article>
  )
})

export function resolveSharedEventForFamily(
  family: Pick<FamilyProfile, 'attendingEventId'>,
  safeEvents: readonly FamilyEvent[],
  attendingIds: readonly string[],
): { title: string; time: string; bothGoing: boolean } | null {
  if (!family.attendingEventId) return null
  const found = safeEvents.find((evt) => evt.id === family.attendingEventId)
  if (!found) return null
  return {
    title: found.title,
    time: found.time,
    bothGoing: attendingIds.includes(found.id),
  }
}
