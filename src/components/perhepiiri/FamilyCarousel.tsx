'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { FamilyCard, resolveSharedEventForFamily, type FamilyCardData } from './FamilyCard'
import type { FamilyEvent } from '@/lib/perhepiiri/protoData'

export interface FamilyCarouselItem extends FamilyCardData {
  id: string
  matchChannelId: string
  distanceKm: number
}

export interface FamilyCarouselProps<T extends FamilyCarouselItem> {
  heading: string
  headingId: string
  families: T[]
  mode: 'discover' | 'match'
  pendingFamilyId?: string | null
  commonInterests?: readonly string[]
  safeEvents?: readonly FamilyEvent[]
  attendingIds?: readonly string[]
  /** Kun true (esim. Perheet-sivulla), jo kiinnostuneet tai mätsätyt näyttävät tarkemman näkymän. */
  showInsightsForInterested?: boolean
  cardWidthClassName?: string
  onSwipe: (family: T, liked: boolean) => void
  onOpenMatchesChat: (matchChannelId: string) => void
  onOpenMap?: (coords: [number, number], label: string) => void
  onUnmatchFamily?: (familyId: string) => void
}

export function FamilyCarousel<T extends FamilyCarouselItem>({
  heading,
  headingId,
  families,
  mode,
  pendingFamilyId = null,
  commonInterests = [],
  safeEvents = [],
  attendingIds = [],
  showInsightsForInterested = false,
  cardWidthClassName = 'w-[86%] shrink-0 snap-start sm:w-[340px] md:w-[360px]',
  onSwipe,
  onOpenMatchesChat,
  onOpenMap,
  onUnmatchFamily,
}: FamilyCarouselProps<T>) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [canScrollPrev, setCanScrollPrev] = useState(false)
  const [canScrollNext, setCanScrollNext] = useState(false)

  const syncScrollControls = useCallback(() => {
    const el = trackRef.current
    if (!el) return
    setCanScrollPrev(el.scrollLeft > 4)
    setCanScrollNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
  }, [])

  useEffect(() => {
    syncScrollControls()
    const handleResize = () => syncScrollControls()
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [families.length, syncScrollControls])

  const scrollByCard = (direction: -1 | 1) => {
    const el = trackRef.current
    if (!el) return
    const firstCard = el.firstElementChild as HTMLElement | null
    const step = firstCard ? firstCard.getBoundingClientRect().width + 12 : 340
    el.scrollBy({ left: direction * step, behavior: 'smooth' })
  }

  return (
    <div className="min-w-0">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 id={headingId} className="text-sm font-bold text-[var(--color-ink)]">
          {heading} ({families.length})
        </h2>
        {families.length > 1 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!canScrollPrev}
              onClick={() => scrollByCard(-1)}
              aria-label="Edellinen perhe karusellissa"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] transition-colors hover:bg-[var(--color-bg)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronLeft aria-hidden="true" size={18} strokeWidth={2.2} />
            </button>
            <button
              type="button"
              disabled={!canScrollNext}
              onClick={() => scrollByCard(1)}
              aria-label="Seuraava perhe karusellissa"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] transition-colors hover:bg-[var(--color-bg)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronRight aria-hidden="true" size={18} strokeWidth={2.2} />
            </button>
          </div>
        )}
      </div>

      <div className="relative">
        {families.length > 1 && canScrollPrev && (
          <button
            type="button"
            onClick={() => scrollByCard(-1)}
            aria-label="Selaa edelliseen perheeseen"
            className="hidden sm:inline-flex absolute -left-3 top-1/2 z-10 -translate-y-1/2 h-11 w-11 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface)]/95 text-[var(--color-ink)] shadow-md backdrop-blur-xs transition-colors hover:bg-[var(--color-bg)]"
          >
            <ChevronLeft aria-hidden="true" size={20} strokeWidth={2.2} />
          </button>
        )}
        {families.length > 1 && canScrollNext && (
          <button
            type="button"
            onClick={() => scrollByCard(1)}
            aria-label="Selaa seuraavaan perheeseen"
            className="hidden sm:inline-flex absolute -right-3 top-1/2 z-10 -translate-y-1/2 h-11 w-11 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface)]/95 text-[var(--color-ink)] shadow-md backdrop-blur-xs transition-colors hover:bg-[var(--color-bg)]"
          >
            <ChevronRight aria-hidden="true" size={20} strokeWidth={2.2} />
          </button>
        )}

        <div
          ref={trackRef}
          onScroll={syncScrollControls}
          role="region"
          aria-roledescription="karuselli"
          aria-labelledby={headingId}
          tabIndex={0}
          className="flex min-w-0 items-stretch snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain touch-pan-x pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
        >
          {families.map((family) => {
            const showDetailed =
              showInsightsForInterested && Boolean(family.likedByMe || family.isMutualMatch)
            return (
              <FamilyCard
                key={family.id}
                family={family}
                variant={showDetailed ? 'detailed' : 'compact'}
                mode={mode}
                showDetailedInsights={showDetailed}
                disabled={pendingFamilyId !== null}
                commonInterests={commonInterests}
                sharedEvent={
                  safeEvents.length > 0
                    ? resolveSharedEventForFamily(family, safeEvents, attendingIds)
                    : null
                }
                className={cardWidthClassName}
                onSwipe={(liked) => onSwipe(family, liked)}
                onOpenChat={() => onOpenMatchesChat(family.matchChannelId)}
                onOpenMap={
                  onOpenMap
                    ? () =>
                        onOpenMap(
                          family.sharedExactCoords ?? family.coords,
                          family.sharedExactCoords
                            ? `match-exact:${family.id}`
                            : `match-area:${family.id}`,
                        )
                    : undefined
                }
                onUnmatch={
                  mode === 'match' && onUnmatchFamily
                    ? () => onUnmatchFamily(family.id)
                    : undefined
                }
              />
            )
          })}
        </div>
      </div>
    </div>
  )
}
