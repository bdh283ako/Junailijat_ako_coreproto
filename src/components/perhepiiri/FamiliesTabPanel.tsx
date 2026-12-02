'use client'

import { useState } from 'react'
import { ChevronDown, EyeOff, RotateCcw, Search } from 'lucide-react'
import { FamilyCard, resolveSharedEventForFamily } from './FamilyCard'
import { FamilyCarousel } from './FamilyCarousel'
import type {
  calcFamilyMatch,
  FamilyEvent,
  FamilyProfile,
  UserProfileState,
} from '@/lib/perhepiiri/protoData'

export type FamilySubTab = 'discover' | 'matches'

type ScoredFamily = FamilyProfile & {
  id: string
  likedByMe: boolean
  likedMe: boolean
  isMutualMatch: boolean
  passedByMe: boolean
  matchChannelId: string
  distanceKm: number
  match: ReturnType<typeof calcFamilyMatch>
}

type FamilyHomeCard = ScoredFamily & {
  familyName: string
  updatedAt: string
}

interface FamilyHomeCarouselProps {
  families: FamilyHomeCard[]
  familyApiError: string | null
  pendingFamilyLikeId: string | null
  isDiscoverable: boolean
  isShowingMatchesFallback: boolean
  onSwipe: (family: FamilyHomeCard, liked: boolean) => void
  onOpenMatchesChat: (familyId: string) => void
  onOpenMap?: (coords: [number, number], label: string) => void
  onUnmatchFamily?: (familyId: string) => void
}

export function FamilyHomeCarousel({
  families,
  familyApiError,
  pendingFamilyLikeId,
  isDiscoverable,
  isShowingMatchesFallback,
  onSwipe,
  onOpenMatchesChat,
  onOpenMap,
  onUnmatchFamily,
}: FamilyHomeCarouselProps) {
  return (
    <section
      aria-labelledby="nearby-families-heading"
      className="mx-auto min-w-0 w-full max-w-[430px] px-4 pt-4 sm:max-w-2xl sm:px-6 md:max-w-4xl"
    >
      {familyApiError && (
        <p
          role="alert"
          className="mb-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
        >
          Perheiden synkronointi epäonnistui: {familyApiError}
        </p>
      )}
      {isShowingMatchesFallback && (
        <p
          role="status"
          className="mb-2 rounded-xl border border-[#2F5D50]/40 bg-[var(--color-accent-soft)] p-3 text-xs text-[var(--color-ink)]"
        >
          {isDiscoverable
            ? 'Valituilla rajauksilla ei löytynyt uusia perheitä. Tässä näkyvät jo syntyneet keskinäiset mätsisi.'
            : 'Perheprofiilisi näkyvyys on pois päältä. Tässä näkyvät jo syntyneet keskinäiset mätsisi.'}
        </p>
      )}
      {families.length === 0 ? (
        <div className="space-y-2">
          <h2
            id="nearby-families-heading"
            className="text-sm font-bold text-[var(--color-ink)]"
          >
            Perheitä lähelläsi (0)
          </h2>
          <p className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-sm text-[var(--color-ink-muted)]">
            {isDiscoverable
              ? 'Valituilla ikä-, kaupunki- ja säderajauksilla ei löytynyt uusia perheitä. Kokeile laajentaa rajauksia tai tarkistaa piilotetut perheet Perheet-välilehdellä.'
              : 'Perheprofiilisi näkyvyys on pois päältä, joten uusien lähialueen perheiden selaus on tauolla. Voit ottaa näkyvyyden käyttöön Profiilin tietosuoja-asetuksissa.'}
          </p>
        </div>
      ) : (
        <FamilyCarousel
          heading="Perheitä lähelläsi"
          headingId="nearby-families-heading"
          families={families}
          mode={isShowingMatchesFallback ? 'match' : 'discover'}
          pendingFamilyId={pendingFamilyLikeId}
          onSwipe={onSwipe}
          onOpenMatchesChat={onOpenMatchesChat}
          onOpenMap={onOpenMap}
          onUnmatchFamily={isShowingMatchesFallback ? onUnmatchFamily : undefined}
        />
      )}
    </section>
  )
}

export interface FamiliesTabPanelProps {
  familySubTab: FamilySubTab
  filteredDeck: FamilyHomeCard[]
  matchedFamilies: ScoredFamily[]
  likedPendingFamilies: ScoredFamily[]
  hiddenFamilies: ScoredFamily[]
  profile: UserProfileState
  familyApiError: string | null
  safeEvents: FamilyEvent[]
  attendingIds: string[]
  onFamilySubTabChange: (tab: FamilySubTab) => void
  onLogSelection: (action: string, detail: string) => void
  onSwipe: (family: FamilyHomeCard, liked: boolean) => void
  onOpenProfileSettings: () => void
  onResetDismissed: () => void
  onOpenMap: (coords: [number, number], label: string) => void
  onOpenMatchesChat: (familyId: string) => void
  onUnmatchFamily?: (familyId: string) => void
  onUnhideFamily?: (familyId: string) => void
  pendingFamilyLikeId?: string | null
}

export function FamiliesTabPanel(props: FamiliesTabPanelProps) {
  const {
    filteredDeck,
    matchedFamilies,
    likedPendingFamilies,
    hiddenFamilies,
    profile,
    familyApiError,
    safeEvents,
    attendingIds,
    onSwipe,
    onOpenProfileSettings,
    onResetDismissed,
    onOpenMap,
    onOpenMatchesChat,
    onUnmatchFamily,
    onUnhideFamily,
    pendingFamilyLikeId = null,
  } = props

  const [expandedMatchId, setExpandedMatchId] = useState<string | null>(null)
  const [showHiddenList, setShowHiddenList] = useState(false)
  const commonInterests = [
    ...profile.defaultPreset.favoriteActivities,
    ...profile.interests,
  ]

  return (
    <div className="mx-auto min-w-0 w-full max-w-[430px] px-4 py-4 sm:max-w-2xl sm:px-6 md:max-w-4xl space-y-5">
      {familyApiError && (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
        >
          Perheiden synkronointi epäonnistui: {familyApiError}
        </p>
      )}

      {/* 1. Koko kuoren levyinen karuselli (kuten etusivulla) */}
      <section aria-labelledby="families-tab-carousel-heading" className="min-w-0">
        {filteredDeck.length > 0 ? (
          <FamilyCarousel
            heading="Perheitä lähelläsi"
            headingId="families-tab-carousel-heading"
            families={filteredDeck}
            mode="discover"
            pendingFamilyId={pendingFamilyLikeId}
            commonInterests={commonInterests}
            safeEvents={safeEvents}
            attendingIds={attendingIds}
            showInsightsForInterested
            cardWidthClassName="w-[86%] shrink-0 snap-start sm:w-[320px] md:w-[340px]"
            onSwipe={onSwipe}
            onOpenMatchesChat={onOpenMatchesChat}
            onOpenMap={onOpenMap}
          />
        ) : (
          <div className="space-y-2">
            <h2
              id="families-tab-carousel-heading"
              className="text-sm font-bold text-[var(--color-ink)]"
            >
              Perheitä lähelläsi (0)
            </h2>
            <div className="bg-white rounded-3xl p-6 text-center border border-slate-200 space-y-3">
              <Search aria-hidden="true" className="mx-auto h-7 w-7 text-[#9E4B16]" strokeWidth={2} />
              <h3 className="font-bold text-slate-900">
                {profile.privacy.discoverable
                  ? 'Ei enempää hakuehtoihin sopivia perheitä'
                  : 'Profiilisi haku on piilotettu'}
              </h3>
              <p className="text-xs text-slate-500">
                Etäisyydet lasketaan kotiseudustasi <strong>{profile.area}</strong> (max{' '}
                {profile.filters.maxDistanceKm} km).
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onOpenProfileSettings}
                  className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-300 text-slate-800 text-xs font-bold"
                >
                  Muokkaa kotiseutua & filttereitä
                </button>
                {hiddenFamilies.length > 0 && (
                  <button
                    type="button"
                    onClick={onResetDismissed}
                    className="min-h-11 px-3.5 py-2 rounded-xl bg-[var(--color-ink)] text-white text-xs font-bold"
                  >
                    Palauta kaikki piilotetut ({hiddenFamilies.length})
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2. Osumat — 3 saraketta kuoreen ilman vaakascrollbarea */}
      <section aria-labelledby="families-matches-heading" className="min-w-0 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 id="families-matches-heading" className="text-sm font-bold text-[var(--color-ink)]">
            Osumat ({matchedFamilies.length})
          </h2>
        </div>

        {matchedFamilies.length === 0 ? (
          <div className="bg-white rounded-2xl p-4 text-center border border-slate-200">
            <p className="text-xs text-slate-500">
              Ei vielä keskinäisiä osumia. Selaa perheitä yllä ja paina Verkostoidu!
            </p>
          </div>
        ) : (
          <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 items-stretch">
            {matchedFamilies.map((fam) => (
              <FamilyCard
                key={fam.id}
                family={fam}
                variant="compact"
                mode="match"
                expandable
                isExpanded={expandedMatchId === fam.id}
                onToggleExpand={() =>
                  setExpandedMatchId((current) => (current === fam.id ? null : fam.id))
                }
                commonInterests={commonInterests}
                sharedEvent={resolveSharedEventForFamily(fam, safeEvents, attendingIds)}
                onOpenMap={() =>
                  onOpenMap(
                    fam.sharedExactCoords ?? fam.coords,
                    fam.sharedExactCoords ? `match-exact:${fam.id}` : `match-area:${fam.id}`,
                  )
                }
                onOpenChat={() => onOpenMatchesChat(fam.matchChannelId)}
                disabled={pendingFamilyLikeId !== null}
                onUnmatch={onUnmatchFamily ? () => onUnmatchFamily(fam.id) : undefined}
              />
            ))}
          </div>
        )}
      </section>

      {/* 3. Kiinnostuit näistä (odottaa toisen perheen vastausta) — 3 saraketta */}
      {likedPendingFamilies.length > 0 && (
        <section aria-labelledby="families-interested-heading" className="min-w-0 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2
              id="families-interested-heading"
              className="text-sm font-bold text-[var(--color-ink)]"
            >
              Kiinnostuit näistä ({likedPendingFamilies.length})
            </h2>
          </div>
          <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 items-stretch">
            {likedPendingFamilies.map((fam) => (
              <FamilyCard
                key={fam.id}
                family={fam}
                variant="compact"
                mode="interested"
                commonInterests={commonInterests}
                disabled={pendingFamilyLikeId !== null}
                onUnmatch={onUnmatchFamily ? () => onUnmatchFamily(fam.id) : undefined}
              />
            ))}
          </div>
        </section>
      )}

      {/* 4. Piilotetut perheet — avattava tarkastelu & palautus */}
      {hiddenFamilies.length > 0 && (
        <section
          aria-labelledby="hidden-families-heading"
          className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 space-y-2"
        >
          <button
            type="button"
            aria-expanded={showHiddenList}
            aria-controls="hidden-families-list"
            onClick={() => setShowHiddenList((prev) => !prev)}
            className="flex min-h-10 w-full items-center justify-between gap-2 text-left text-xs font-bold text-[var(--color-ink)]"
          >
            <span id="hidden-families-heading" className="inline-flex items-center gap-1.5">
              <EyeOff
                aria-hidden="true"
                size={14}
                strokeWidth={2}
                className="text-[var(--color-ink-muted)]"
              />
              Piilotetut perheet ({hiddenFamilies.length})
            </span>
            <ChevronDown
              aria-hidden="true"
              size={16}
              strokeWidth={2}
              className={`transition-transform ${showHiddenList ? 'rotate-180' : ''}`}
            />
          </button>

          <div id="hidden-families-list" hidden={!showHiddenList} className="space-y-2 pt-1">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--color-border)]/50 pb-2">
              <p className="text-[11px] text-[var(--color-ink-muted)]">
                Voit palauttaa yksittäisen perheen tai kaikki takaisin ehdotuksiin.
              </p>
              <button
                type="button"
                disabled={pendingFamilyLikeId !== null}
                onClick={onResetDismissed}
                className="shrink-0 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--color-ink)] hover:bg-[var(--color-surface-alt)] disabled:opacity-50"
              >
                Palauta kaikki
              </button>
            </div>

            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {hiddenFamilies.map((fam) => (
                <li
                  key={fam.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-border)]/70 bg-[var(--color-bg)] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-bold text-[var(--color-ink)]">
                      <span className="truncate">{fam.name}</span>
                      {fam.isDemo && (
                        <span className="shrink-0 rounded-full bg-[#2E211B] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#FAF3EA]">
                          Demo
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[11px] text-[var(--color-ink-muted)]">
                      {fam.area} · {fam.childrenAges}
                    </p>
                  </div>
                  {onUnhideFamily && (
                    <button
                      type="button"
                      disabled={pendingFamilyLikeId !== null}
                      onClick={() => onUnhideFamily(fam.id)}
                      className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl bg-[#9CB9B7] px-2.5 py-1 text-[11px] font-bold text-[#17302C] transition-[filter] hover:brightness-95 disabled:opacity-50"
                    >
                      <RotateCcw aria-hidden="true" size={12} strokeWidth={2.2} />
                      Palauta
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </div>
  )
}
