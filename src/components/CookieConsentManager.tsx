'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import Script from 'next/script'
import { Analytics } from '@vercel/analytics/next'
import { Accessibility, Cookie, ShieldCheck, SlidersHorizontal, X } from 'lucide-react'

const CONSENT_STORAGE_KEY = 'perhepiiri_cookie_consent_v1'
const CONSENT_VERSION = 1

export interface CookieConsentChoice {
  version: number
  necessary: true
  analytics: boolean
  updatedAt: string
}

function readStoredConsent(): CookieConsentChoice | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<CookieConsentChoice>
    if (
      parsed &&
      parsed.version === CONSENT_VERSION &&
      parsed.necessary === true &&
      typeof parsed.analytics === 'boolean'
    ) {
      return {
        version: CONSENT_VERSION,
        necessary: true,
        analytics: parsed.analytics,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      }
    }
  } catch {
    // Ignore corrupt storage
  }
  return null
}

function saveConsent(analytics: boolean): CookieConsentChoice {
  const next: CookieConsentChoice = {
    version: CONSENT_VERSION,
    necessary: true,
    analytics,
    updatedAt: new Date().toISOString(),
  }
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Ignore storage quota / private mode errors
  }
  return next
}

export function CookieConsentManager({
  googleAnalyticsId,
}: {
  googleAnalyticsId?: string
}) {
  const [hydrated, setHydrated] = useState(false)
  const [consent, setConsent] = useState<CookieConsentChoice | null>(null)
  const [bannerOpen, setBannerOpen] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [draftAnalytics, setDraftAnalytics] = useState(false)
  const reopenTriggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const stored = readStoredConsent()
    setConsent(stored)
    setDraftAnalytics(stored?.analytics ?? false)
    setBannerOpen(!stored)
    setHydrated(true)
  }, [])

  // WCAG 2.1.1 / 2.1.2: Uudelleen avattu evästedialogi sulkeutuu Escape-näppäimellä
  // ja palauttaa fokuksen avauspainikkeeseen.
  useEffect(() => {
    if (!bannerOpen || !consent) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setBannerOpen(false)
        setDetailsOpen(false)
        requestAnimationFrame(() => reopenTriggerRef.current?.focus())
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [bannerOpen, consent])

  const applyChoice = (analytics: boolean) => {
    const saved = saveConsent(analytics)
    setConsent(saved)
    setDraftAnalytics(analytics)
    setBannerOpen(false)
    setDetailsOpen(false)
  }

  const analyticsAllowed = consent?.analytics === true

  return (
    <>
      {/* Valinnainen analytiikka latautuu EU ePrivacy / GDPR -vaatimusten mukaisesti VAIN suostumuksen jälkeen */}
      {analyticsAllowed && <Analytics />}
      {analyticsAllowed && googleAnalyticsId && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${googleAnalyticsId}`}
            strategy="afterInteractive"
          />
          <Script id="google-analytics" strategy="afterInteractive">
            {`
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', ${JSON.stringify(googleAnalyticsId)}, { anonymize_ip: true });
`}
          </Script>
        </>
      )}

      {hydrated && bannerOpen && (
        <div
          role="dialog"
          aria-modal="false"
          aria-labelledby="cookie-consent-heading"
          aria-describedby="cookie-consent-description"
          className="fixed inset-x-3 bottom-3 z-[1500] mx-auto max-w-2xl rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-strong)] p-4 text-[var(--color-ink)] shadow-2xl sm:inset-x-4 sm:bottom-4 sm:p-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <Cookie
                aria-hidden="true"
                size={18}
                strokeWidth={2}
                className="shrink-0 text-[var(--color-accent)]"
              />
              <h2
                id="cookie-consent-heading"
                className="text-sm font-bold text-[var(--color-ink)]"
              >
                Evästeet ja tietosuoja
              </h2>
            </div>
            {consent && (
              <button
                type="button"
                onClick={() => {
                  setBannerOpen(false)
                  setDetailsOpen(false)
                  requestAnimationFrame(() => reopenTriggerRef.current?.focus())
                }}
                aria-label="Sulje evästeasetukset"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-transparent text-[var(--color-ink-muted)] hover:border-[var(--color-border)] hover:bg-[var(--color-bg)] hover:text-[var(--color-ink)]"
              >
                <X aria-hidden="true" size={16} strokeWidth={2} />
              </button>
            )}
          </div>

          <p
            id="cookie-consent-description"
            className="mt-2 text-xs leading-relaxed text-[var(--color-ink-muted)]"
          >
            Käytämme <strong>välttämättömiä evästeitä</strong> Google-kirjautumisen istunnon ja
            tietoturvan (CSRF-suojaus) varmistamiseen. Valinnaista{' '}
            <strong>kävijäanalytiikkaa</strong> käytetään vain erillisellä suostumuksellasi
            palvelun kehittämiseen — ei mainontaan tai kolmannen osapuolen profilointiin. Voit
            muuttaa tai peruuttaa valintasi milloin tahansa.{' '}
            <Link
              href="/saavutettavuus"
              className="font-semibold text-[var(--color-accent)] underline hover:no-underline"
            >
              Saavutettavuusseloste
            </Link>
          </p>

          {detailsOpen && (
            <div className="mt-3 space-y-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] p-3 text-xs">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--color-ink)]">
                    <ShieldCheck
                      aria-hidden="true"
                      size={14}
                      strokeWidth={2}
                      className="shrink-0 text-[#2F5D50]"
                    />
                    <span>Välttämättömät evästeet</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--color-ink-muted)]">
                    Kirjautumisistunto (<code>authjs.session-token</code>), CSRF-suojaus ja
                    evästevalintasi tallennus. Aina päällä, jotta palvelu toimii turvallisesti.
                  </p>
                </div>
                <span className="shrink-0 rounded-md border border-[#2F5D50]/65 bg-[var(--color-accent-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--color-on-accent-soft)]">
                  Aina käytössä
                </span>
              </div>

              <div className="border-t border-[var(--color-border)]/70 pt-2 flex items-start justify-between gap-3">
                <label
                  htmlFor="cookie-analytics-toggle"
                  className="min-w-0 cursor-pointer"
                >
                  <span className="block font-semibold text-[var(--color-ink)]">
                    Kävijäanalytiikka (valinnainen)
                  </span>
                  <span className="mt-0.5 block text-[11px] text-[var(--color-ink-muted)]">
                    Yleinen sivulataus- ja suorituskykymittaus (Vercel Analytics
                    {googleAnalyticsId ? ' / Google Analytics' : ''}). Oletuksena pois päältä.
                  </span>
                </label>
                <input
                  id="cookie-analytics-toggle"
                  type="checkbox"
                  checked={draftAnalytics}
                  onChange={(e) => setDraftAnalytics(e.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-[#2F5D50]"
                />
              </div>
            </div>
          )}

          {/* EU/Traficom-vaatimus: "Vain välttämättömät" ja "Hyväksy kaikki" samanarvoisina */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setDetailsOpen((open) => !open)}
              aria-expanded={detailsOpen}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)]/80 bg-[var(--color-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)] hover:border-[var(--color-border)] hover:bg-[var(--color-surface)]"
            >
              <SlidersHorizontal aria-hidden="true" size={14} strokeWidth={2} />
              <span>{detailsOpen ? 'Piilota asetukset' : 'Asetukset'}</span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {detailsOpen ? (
                <button
                  type="button"
                  onClick={() => applyChoice(draftAnalytics)}
                  className="rounded-lg border border-[#2F5D50] bg-[#2F5D50] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:brightness-95"
                >
                  Tallenna valinnat
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => applyChoice(false)}
                    className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-bg)]"
                  >
                    Vain välttämättömät
                  </button>
                  <button
                    type="button"
                    onClick={() => applyChoice(true)}
                    className="rounded-lg border border-[#2F5D50] bg-[#2F5D50] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:brightness-95"
                  >
                    Hyväksy kaikki
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Suostumuksen peruutus/muutos (GDPR art. 7(3)) ja Saavutettavuusseloste (EU 2016/2102) */}
      {hydrated && !bannerOpen && (
        <div
          aria-label="Tietosuoja- ja saavutettavuuslinkit"
          className="fixed bottom-3 left-3 z-[1400] flex items-center gap-1.5 print:hidden"
        >
          <button
            ref={reopenTriggerRef}
            type="button"
            onClick={() => {
              setDraftAnalytics(consent?.analytics ?? false)
              setDetailsOpen(true)
              setBannerOpen(true)
            }}
            aria-label="Muuta evästeasetuksia"
            title="Evästeasetukset"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)]/95 px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink)] shadow-sm backdrop-blur-xs transition-colors hover:bg-[var(--color-bg)]"
          >
            <Cookie aria-hidden="true" size={13} strokeWidth={2} />
            <span className="hidden sm:inline">Evästeet</span>
          </button>
          <Link
            href="/saavutettavuus"
            aria-label="Saavutettavuusseloste"
            title="Saavutettavuusseloste"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)]/95 px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink)] shadow-sm backdrop-blur-xs transition-colors hover:bg-[var(--color-bg)]"
          >
            <Accessibility aria-hidden="true" size={13} strokeWidth={2} />
            <span className="hidden sm:inline">Saavutettavuus</span>
          </Link>
        </div>
      )}
    </>
  )
}
