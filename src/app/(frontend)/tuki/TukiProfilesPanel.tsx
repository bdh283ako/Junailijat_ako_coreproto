'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react'

interface TechnicalUserProfileRecord {
  id: number
  familyCode: string
  email: string | null
  displayName: string
  familyName: string | null
  accountType: 'google' | 'demo' | 'legacy'
  providerKind: string
  onboardingCompleted: boolean
  discoverable: boolean
  coarseCity: string | null
  hasExactLocationSaved: boolean
  childrenCount: number
  matchesCount: number
  participationsCount: number
  aiPrompts24h: number
  emailsSent24h: number
  createdAt: string
  updatedAt: string
  lastLoginAt: string | null
  loginCount: number
  loginErrorCount: number
  lastLoginError: string | null
  lastLoginErrorAt: string | null
}

interface AuthErrorRecord {
  id: number
  userId: string | null
  email: string | null
  provider: string
  status: 'success' | 'error'
  errorMessage: string | null
  createdAt: string
}

interface ProfilesApiResponse {
  ok?: boolean
  summary?: {
    total: number
    realUsers: number
    demoUsers: number
    legacyUsers: number
    completedOnboarding: number
    recentAuthErrorsCount: number
  }
  profiles?: TechnicalUserProfileRecord[]
  recentAuthErrors?: AuthErrorRecord[]
  error?: string
}

function formatDateTimeFi(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('fi-FI', {
    timeZone: 'Europe/Helsinki',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

type AccountFilter = 'real' | 'demo' | 'errors' | 'all'

export interface TukiProfilesPanelProps {
  refreshToken: number
}

export default function TukiProfilesPanel({ refreshToken }: TukiProfilesPanelProps) {
  const [data, setData] = useState<ProfilesApiResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [accountFilter, setAccountFilter] = useState<AccountFilter>('real')
  const [searchQuery, setSearchQuery] = useState('')

  const loadProfiles = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/akocoreproto-antigravity/tuki/profiles', {
        cache: 'no-store',
      })
      const json = (await res.json()) as ProfilesApiResponse
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`)
      }
      setData(json)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Käyttäjäprofiilien teknisten tietojen lataus epäonnistui.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadProfiles()
  }, [loadProfiles, refreshToken])

  const filteredProfiles = useMemo(() => {
    const all = data?.profiles ?? []
    const q = searchQuery.trim().toLowerCase()
    return all.filter((item) => {
      if (accountFilter === 'real' && item.accountType !== 'google') return false
      if (accountFilter === 'demo' && item.accountType === 'google') return false
      if (accountFilter === 'errors' && item.loginErrorCount === 0) return false
      if (!q) return true
      const haystack = [
        item.familyCode,
        item.email ?? '',
        item.displayName,
        item.familyName ?? '',
        item.coarseCity ?? '',
        item.providerKind,
        item.lastLoginError ?? '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [data?.profiles, accountFilter, searchQuery])

  const summary = data?.summary
  const recentAuthErrors = data?.recentAuthErrors ?? []

  return (
    <section className="mt-5 space-y-5">
      {/* Tietosuojaminimointi-ilmoitus */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#2F5D50]/40 bg-[#E7F1EF] px-4 py-3 text-xs text-[#1A3C34]">
        <div className="flex items-start gap-2">
          <Lock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
          <div>
            <strong>Tietosuojaminimoitu tekninen katselmointinäkymä:</strong> Tarkkoja
            kotiosoitteita, koordinaatteja, lasten ikä- tai sukupuolitietoja, läheisiä tai
            vapaamuotoisia esittelytekstejä <strong>ei haeta eikä näytetä</strong>. Näkymä
            näyttää vain tuen tarvitsemat tekniset tili-, tila- ja kirjautumistiedot.
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadProfiles()}
          disabled={loading}
          className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[#2F5D50]/50 bg-white px-3 py-1.5 text-xs font-semibold text-[#1A3C34] transition hover:bg-[#F7F6F3] disabled:opacity-60"
        >
          <RefreshCw
            aria-hidden="true"
            className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
            strokeWidth={2}
          />
          Päivitä
        </button>
      </div>

      {/* KPI-kortit */}
      {summary && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#7E7A70]/50 bg-white p-4 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#574941]">
              Oikeat Google-tilit
            </div>
            <div className="mt-1 font-display text-2xl font-bold text-[#2E211B]">
              {summary.realUsers}
            </div>
            <div className="mt-0.5 text-xs text-[#574941]">
              Profiili valmis: <strong>{summary.completedOnboarding}</strong>
            </div>
          </div>

          <div className="rounded-2xl border border-[#7E7A70]/50 bg-white p-4 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#574941]">
              Demoprofiilit
            </div>
            <div className="mt-1 font-display text-2xl font-bold text-[#2E211B]">
              {summary.demoUsers}
            </div>
            <div className="mt-0.5 text-xs text-[#574941]">
              Legacy: {summary.legacyUsers} · Yhteensä: {summary.total}
            </div>
          </div>

          <div className="rounded-2xl border border-[#7E7A70]/50 bg-white p-4 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#574941]">
              Kirjautumisvirheet (loki)
            </div>
            <div
              className={`mt-1 font-display text-2xl font-bold ${
                summary.recentAuthErrorsCount > 0 ? 'text-rose-800' : 'text-[#2F5D50]'
              }`}
            >
              {summary.recentAuthErrorsCount}
            </div>
            <div className="mt-0.5 text-xs text-[#574941]">
              {summary.recentAuthErrorsCount > 0
                ? 'Tarkista virheloki alla'
                : 'Ei kirjautumisvirheitä lokissa'}
            </div>
          </div>

          <div className="rounded-2xl border border-[#7E7A70]/50 bg-white p-4 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#574941]">
              Suodatettu näkymä
            </div>
            <div className="mt-1 font-display text-2xl font-bold text-[#2E211B]">
              {filteredProfiles.length}
            </div>
            <div className="mt-0.5 text-xs text-[#574941]">
              Riviä näkyvissä valituilla ehdoilla
            </div>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
        >
          {error}
        </div>
      )}

      {/* Suodattimet & haku */}
      <div className="rounded-2xl border border-[#7E7A70]/50 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="inline-flex items-center gap-2 font-display text-lg font-bold text-[#2E211B]">
              <Users aria-hidden="true" className="h-5 w-5 text-[#2F5D50]" strokeWidth={2} />
              Käyttäjät &amp; perheprofiilien tekniset tiedot
            </h2>
            <p className="mt-0.5 text-xs text-[#574941]">
              Tunnus, näyttönimi, tilin tyyppi, karkea kunta, aktiviteettimäärät sekä viimeisin
              kirjautuminen ja mahdolliset kirjautumisvirheet.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['real', 'Oikeat käyttäjät'],
                ['demo', 'Demoprofiilit'],
                ['errors', 'Virheitä'],
                ['all', 'Kaikki'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setAccountFilter(value)}
                className={`min-h-10 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  accountFilter === value
                    ? 'border-[#9E4B16] bg-[#9E4B16] text-white'
                    : 'border-[#7E7A70] bg-white text-[#2E211B] hover:bg-[#F0EEE9]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative max-w-md">
          <label htmlFor="tuki-profiles-search" className="sr-only">
            Hae käyttäjää tunnuksella, sähköpostilla tai nimellä
          </label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#574941]"
            strokeWidth={2}
          />
          <input
            id="tuki-profiles-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Hae tunnuksella, sähköpostilla, nimellä tai kunnalla…"
            className="min-h-10 w-full rounded-xl border border-[#7E7A70]/70 bg-[#F7F6F3] py-2 pl-9 pr-3 text-xs text-[#2E211B]"
          />
        </div>

        {loading && !data ? (
          <p className="text-sm text-[#574941]">Ladataan käyttäjätietoja…</p>
        ) : filteredProfiles.length === 0 ? (
          <p className="rounded-xl border border-[#7E7A70]/30 bg-[#F7F6F3] px-4 py-3 text-sm text-[#574941]">
            Ei käyttäjäprofiileja valituilla suodattimilla.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#7E7A70]/40">
            <table className="min-w-full divide-y divide-[#7E7A70]/30 text-left text-xs">
              <thead className="bg-[#F0EEE9] text-[11px] font-bold uppercase tracking-wide text-[#574941]">
                <tr>
                  <th className="px-3 py-2.5">Tunnus &amp; tili</th>
                  <th className="px-3 py-2.5">Näyttönimi &amp; kunta</th>
                  <th className="px-3 py-2.5">Profiilin tila</th>
                  <th className="px-3 py-2.5">Käyttö &amp; määrät</th>
                  <th className="px-3 py-2.5">Kirjautuminen &amp; virheet</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#7E7A70]/20 bg-white">
                {filteredProfiles.map((user) => (
                  <tr key={user.id} className="align-top hover:bg-[#F7F6F3]/60">
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-bold text-[#2E211B]">
                          {user.familyCode}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            user.accountType === 'google'
                              ? 'bg-[#2F5D50] text-white'
                              : 'bg-stone-200 text-[#2E211B]'
                          }`}
                        >
                          {user.providerKind}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-[#574941]">
                        {user.email || '—'}
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#574941]">
                        Luotu: {formatDateTimeFi(user.createdAt)}
                      </div>
                    </td>

                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-[#2E211B]">{user.displayName}</div>
                      {user.familyName && user.familyName !== user.displayName && (
                        <div className="text-[11px] text-[#574941]">
                          Perhe: {user.familyName}
                        </div>
                      )}
                      <div className="mt-0.5 text-[11px] text-[#574941]">
                        Kunta: <strong>{user.coarseCity || '—'}</strong> · Tarkka sijainti:{' '}
                        <strong>{user.hasExactLocationSaved ? 'Kyllä' : 'Ei'}</strong>
                      </div>
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="flex flex-col gap-1">
                        {user.onboardingCompleted ? (
                          <span className="inline-flex w-fit items-center gap-1 rounded-full border border-emerald-300 bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                            <CheckCircle2 className="h-3 w-3" strokeWidth={2} />
                            Profiili valmis
                          </span>
                        ) : (
                          <span className="inline-flex w-fit items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                            <AlertTriangle className="h-3 w-3" strokeWidth={2} />
                            Kesken
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#574941]">
                          {user.discoverable ? (
                            <>
                              <Eye className="h-3 w-3 text-[#2F5D50]" strokeWidth={2} />
                              Näkyy haussa
                            </>
                          ) : (
                            <>
                              <EyeOff className="h-3 w-3 text-[#574941]" strokeWidth={2} />
                              Piilotettu
                            </>
                          )}
                        </span>
                      </div>
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap text-[11px] text-[#2E211B]">
                      <div>
                        Lapset: <strong>{user.childrenCount} kpl</strong>
                      </div>
                      <div>
                        Mätsit: <strong>{user.matchesCount}</strong> · Tapahtumat:{' '}
                        <strong>{user.participationsCount}</strong>
                      </div>
                      <div className="text-[#574941]">
                        24 h: AI {user.aiPrompts24h}/10 · Email {user.emailsSent24h}/10
                      </div>
                    </td>

                    <td className="px-3 py-2.5">
                      <div className="text-[11px] text-[#2E211B]">
                        Viimeisin kirjautuminen:{' '}
                        <strong>
                          {user.lastLoginAt
                            ? formatDateTimeFi(user.lastLoginAt)
                            : user.accountType === 'google'
                              ? `Päivitetty ${formatDateTimeFi(user.updatedAt)}`
                              : 'Ei kirjautumisia (demo)'}
                        </strong>
                      </div>
                      {user.loginCount > 0 && (
                        <div className="text-[11px] text-[#574941]">
                          Onnistuneet kirjautumiset lokissa: {user.loginCount}
                        </div>
                      )}
                      {user.loginErrorCount > 0 ? (
                        <div className="mt-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] text-rose-900">
                          <span className="inline-flex items-center gap-1 font-bold">
                            <ShieldAlert className="h-3 w-3" strokeWidth={2} />
                            {user.loginErrorCount} virhettä (
                            {formatDateTimeFi(user.lastLoginErrorAt)})
                          </span>
                          {user.lastLoginError && (
                            <div className="mt-0.5 font-mono text-[10px]">
                              {user.lastLoginError}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#2F5D50]">
                          <ShieldCheck className="h-3 w-3" strokeWidth={2} />
                          Ei kirjautumisvirheitä
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Viimeisimmät kirjautumisvirheet (globaali loki) */}
      {recentAuthErrors.length > 0 && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50/70 p-5 shadow-xs space-y-3">
          <h3 className="inline-flex items-center gap-2 font-display text-base font-bold text-rose-950">
            <ShieldAlert aria-hidden="true" className="h-5 w-5 text-rose-800" strokeWidth={2} />
            Viimeisimmät kirjautumisvirheet ({recentAuthErrors.length})
          </h3>
          <div className="overflow-x-auto rounded-xl border border-rose-200 bg-white">
            <table className="min-w-full divide-y divide-rose-100 text-left text-xs">
              <thead className="bg-rose-50 text-[11px] font-bold uppercase tracking-wide text-rose-900">
                <tr>
                  <th className="px-3 py-2">Aika</th>
                  <th className="px-3 py-2">Sähköposti</th>
                  <th className="px-3 py-2">Tarjoaja</th>
                  <th className="px-3 py-2">Virheviesti</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rose-100">
                {recentAuthErrors.map((errRow) => (
                  <tr key={errRow.id} className="align-top">
                    <td className="px-3 py-2 whitespace-nowrap text-[#574941]">
                      {formatDateTimeFi(errRow.createdAt)}
                    </td>
                    <td className="px-3 py-2 font-mono text-[#2E211B]">
                      {errRow.email || '—'}
                    </td>
                    <td className="px-3 py-2 text-[#574941]">{errRow.provider}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-rose-900">
                      {errRow.errorMessage || 'Tuntematon kirjautumisvirhe'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}
