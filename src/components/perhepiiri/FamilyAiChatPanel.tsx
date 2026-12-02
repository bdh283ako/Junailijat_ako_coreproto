'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ExternalLink, Lock, RotateCcw, Send, ShieldCheck, Sparkles } from 'lucide-react'
import type { FamilyEvent, UserProfileState } from '@/lib/perhepiiri/protoData'

interface AiQuotaStatus {
  limit: number
  used: number
  remaining: number
  resetAt: string | null
  windowHours: number
}

interface AiChatMessage {
  id: string
  role: 'user' | 'model'
  text: string
  createdAt: string
  model?: string
}

interface FamilyAiChatPanelProps {
  profile: UserProfileState
  nearbyEvents: (FamilyEvent & { distanceKm?: number })[]
  anonymousAlias?: string
  onAnonymousMessageSent?: () => void
}

const QUICK_PROMPTS = [
  'Mitä kivaa tekemistä meidän perheelle löytyy läheltä lähipäivinä?',
  'Ehdota 3 maksutonta puisto- tai muskari-ideaa ilman että kukaan ehdottaa eroa.',
  'Auta kirjoittamaan rento esittelyviesti uudelle perhemätsille.',
] as const

export const AI_CONSENT_STORAGE_PREFIX = 'perhepiiri_ai_gemini_consent_v1_'

export type AiConsentStatus = 'pending' | 'accepted' | 'declined'

export function getAiConsentStorageKey(
  profile: Pick<UserProfileState, 'familyName' | 'parentDisplayName'>,
): string {
  return `${AI_CONSENT_STORAGE_PREFIX}${encodeURIComponent(
    (profile.familyName || profile.parentDisplayName || 'user').trim().toLowerCase(),
  )}`
}

function formatResetTime(iso: string | null): string {
  if (!iso) return ''
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return ''
  return parsed.toLocaleString('fi-FI', { dateStyle: 'short', timeStyle: 'short' })
}

export function FamilyAiChatPanel({
  profile,
  nearbyEvents,
  anonymousAlias,
  onAnonymousMessageSent,
}: FamilyAiChatPanelProps) {
  const displayAlias = anonymousAlias?.trim() || 'Anonyymi'
  const [messages, setMessages] = useState<AiChatMessage[]>([])
  const [input, setInput] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [quota, setQuota] = useState<AiQuotaStatus>({
    limit: 10,
    used: 0,
    remaining: 10,
    resetAt: null,
    windowHours: 24,
  })
  const [isConfigured, setIsConfigured] = useState<boolean | null>(null)
  const [activeModel, setActiveModel] = useState<string | null>(null)
  const [isLoadingQuota, setIsLoadingQuota] = useState(true)
  const [consentStatus, setConsentStatus] = useState<AiConsentStatus>('pending')
  const listRef = useRef<HTMLDivElement>(null)

  const consentStorageKey = getAiConsentStorageKey(profile)

  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      const saved = window.localStorage.getItem(consentStorageKey)
      if (saved === 'accepted' || saved === 'declined') {
        setConsentStatus(saved)
      } else {
        setConsentStatus('pending')
      }
    } catch {
      setConsentStatus('pending')
    }
  }, [consentStorageKey])

  const updateConsent = (next: AiConsentStatus) => {
    setConsentStatus(next)
    if (next !== 'accepted') {
      setMessages([])
      setInput('')
      setError(null)
    }
    if (typeof window !== 'undefined') {
      try {
        if (next === 'pending') {
          window.localStorage.removeItem(consentStorageKey)
        } else {
          window.localStorage.setItem(consentStorageKey, next)
        }
      } catch {
        // Ignore storage errors
      }
    }
    void fetch('/api/akocoreproto-antigravity/ai-consent', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
      cache: 'no-store',
    }).catch(() => {
      // Keep optimistic UI state; server enforces on next request
    })
  }

  useEffect(() => {
    let cancelled = false
    const loadQuota = async () => {
      try {
        const res = await fetch('/api/akocoreproto-antigravity/ai-chat', {
          cache: 'no-store',
        })
        if (!res.ok) return
        const data = (await res.json()) as {
          quota?: AiQuotaStatus
          consent?: { status?: AiConsentStatus }
          configured?: boolean
          model?: string
        }
        if (cancelled) return
        if (data.quota) setQuota(data.quota)
        if (
          data.consent?.status === 'accepted' ||
          data.consent?.status === 'declined' ||
          data.consent?.status === 'pending'
        ) {
          setConsentStatus(data.consent.status)
          if (typeof window !== 'undefined') {
            try {
              if (data.consent.status === 'pending') {
                window.localStorage.removeItem(consentStorageKey)
              } else {
                window.localStorage.setItem(consentStorageKey, data.consent.status)
              }
            } catch {
              // Ignore storage errors
            }
          }
        }
        if (typeof data.configured === 'boolean') setIsConfigured(data.configured)
        if (typeof data.model === 'string') setActiveModel(data.model)
      } catch {
        // Ignore transient status fetch errors
      } finally {
        if (!cancelled) setIsLoadingQuota(false)
      }
    }
    void loadQuota()
    return () => {
      cancelled = true
    }
  }, [consentStorageKey])

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight
    }
  }, [messages, isSending])

  const contextSummaryParts = useMemo(() => {
    const parts: string[] = []
    if (profile.area) parts.push(profile.area)
    if (profile.children.length > 0) {
      parts.push(`Lapset: ${profile.children.map((c) => c.ageLabel || c.group).join(', ')}`)
    }
    const activities = profile.defaultPreset.favoriteActivities
    if (activities.length > 0) {
      parts.push(`Suosikit: ${activities.slice(0, 3).join(', ')}`)
    }
    if (profile.defaultPreset.onlyFreeEvents) parts.push('Maksuttomat')
    if (profile.defaultPreset.weekendOrEveningFocus) parts.push('Viikonloput & illat')
    return parts
  }, [profile])

  const nearbyEventSnippets = useMemo(
    () =>
      nearbyEvents.slice(0, 12).map((evt) => ({
        title: evt.title,
        venue: evt.venue,
        city: evt.city,
        time: evt.time,
        ageGroup: evt.ageGroup,
        price: evt.price,
        distanceKm: evt.distanceKm,
      })),
    [nearbyEvents],
  )

  const sendPrompt = async (rawText: string) => {
    const text = rawText.trim()
    if (consentStatus !== 'accepted' || !text || isSending || quota.remaining <= 0) return

    setError(null)
    setIsSending(true)
    const userMsg: AiChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text,
      createdAt: new Date().toISOString(),
    }
    const historyPayload = messages.slice(-8).map((m) => ({ role: m.role, text: m.text }))
    setMessages((prev) => [...prev, userMsg])
    setInput('')

    try {
      const res = await fetch('/api/akocoreproto-antigravity/ai-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: historyPayload,
          nearbyEvents: nearbyEventSnippets,
        }),
      })
      const data = (await res.json()) as {
        answer?: string
        model?: string
        quota?: AiQuotaStatus
        error?: string
      }

      if (data.quota) setQuota(data.quota)

      if (!res.ok || !data.answer) {
        setError(data.error || `AI-vastaus epäonnistui (HTTP ${res.status}).`)
        setMessages((prev) => prev.filter((m) => m.id !== userMsg.id))
        setInput(text)
        return
      }

      if (data.model) setActiveModel(data.model)
      onAnonymousMessageSent?.()
      setMessages((prev) => [
        ...prev,
        {
          id: `model-${Date.now()}`,
          role: 'model',
          text: data.answer!,
          createdAt: new Date().toISOString(),
          model: data.model,
        },
      ])
    } catch {
      setError('Yhteys AI-palveluun epäonnistui. Tarkista verkkoyhteys ja yritä uudelleen.')
      setMessages((prev) => prev.filter((m) => m.id !== userMsg.id))
      setInput(text)
    } finally {
      setIsSending(false)
    }
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    void sendPrompt(input)
  }

  const quotaExhausted = quota.remaining <= 0

  return (
    <section
      aria-labelledby="family-ai-heading"
      className="bg-white rounded-3xl p-4 md:p-5 border border-[var(--color-border)] space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#2F5D50] px-2.5 py-0.5 text-[10px] font-bold uppercase text-white">
              <Sparkles aria-hidden="true" size={12} strokeWidth={2} />
              Tralalero Taapero · AI (Gemini)
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#2F5D50]/35 bg-[#E7F1EF] px-2.5 py-0.5 text-[11px] font-bold text-[#1A3C34]">
              Nimimerkkisi: {displayAlias}
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                quotaExhausted
                  ? 'border-rose-300 bg-rose-100 text-rose-800'
                  : 'border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-ink)]'
              }`}
            >
              {isLoadingQuota
                ? 'Tarkistetaan kiintiötä...'
                : `${quota.remaining}/${quota.limit} kysymystä jäljellä (24 h)`}
            </span>
          </div>
          <h2 id="family-ai-heading" className="mt-1 text-sm md:text-base font-extrabold text-slate-900">
            Tralalero Taapero — perheiden AI-apuri (0 % Vauva.fi-draamaa)
          </h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-700">
            Toisin kuin legendaarisilla Vauva.fi-palstoilla, täällä kukaan ei ehdota eroa kun
            kysyt kivaa muskaria, eikä kerro 7 kk ikäisen lapsensa lukevan jo Hegeliä.
          </p>
          <p className="mt-1 text-[11px] text-slate-600">
            Konteksti profiilistasi:{' '}
            <strong>
              {contextSummaryParts.length > 0
                ? contextSummaryParts.join(' • ')
                : 'Perustiedot'}
            </strong>
            . Tarkkaa kotiosoitetta ei lähetetä tekoälylle.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {consentStatus === 'accepted' && (
            <button
              type="button"
              onClick={() => updateConsent('declined')}
              className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[#7E7A70] bg-[#3A3733] px-2.5 py-1.5 text-[11px] font-semibold text-[#F0EEE9] hover:bg-[#2E211B]"
            >
              <Lock aria-hidden="true" size={12} strokeWidth={2} />
              Peru AI-lupa
            </button>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([])
                setError(null)
              }}
              className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface)]"
            >
              <RotateCcw aria-hidden="true" size={13} strokeWidth={2} />
              Tyhjennä
            </button>
          )}
        </div>
      </div>

      {consentStatus !== 'accepted' ? (
        <div
          role="region"
          aria-labelledby="ai-consent-heading"
          className="space-y-3 rounded-2xl border border-[#7E7A70] bg-[#2E211B] p-4 text-[#F0EEE9]"
        >
          <div className="flex items-center gap-2">
            <ShieldCheck aria-hidden="true" size={18} strokeWidth={2} className="shrink-0 text-[#E7F1EF]" />
            <h3 id="ai-consent-heading" className="text-sm font-bold text-white">
              {consentStatus === 'declined'
                ? 'AI-apurin käyttö on estetty'
                : 'Hyväksy tietojen välitys Google Gemini API:in ennen käyttöä'}
            </h3>
          </div>
          {consentStatus === 'declined' ? (
            <p className="text-xs leading-relaxed text-[#F0EEE9]/95">
              Et ole antanut lupaa tietojen välittämiseen Google Gemini API:in, joten{' '}
              <strong>Tralalero Taapero</strong> -AI-apuri on estetty eikä mitään profiili- tai
              tapahtumatietojasi lähetetä tekoälylle. Jos haluat ottaa AI-apurin myöhemmin
              käyttöön, <strong>nollaa ensin käyttökielto Profiilin tietosuoja-asetuksista</strong>{' '}
              ja palaa sitten hyväksymään tietojen välitys tällä Yhteisö-sivulla.
            </p>
          ) : (
            <p className="text-xs leading-relaxed text-[#F0EEE9]/95">
              Jotta <strong>Tralalero Taapero</strong> voi antaa perheellesi sopivia
              lähitapahtumavinkkejä, palvelu välittää jokaisen kysymyksen mukana Google Gemini API:in:
            </p>
          )}
          <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-[#F0EEE9]/95">
            <li>
              <strong>Profiilikonteksti:</strong> perhenimi, karkea kotialue/kunta, lasten
              ikämerkinnät/ikäryhmät, läheisten roolit (ilman nimiä), mieliaktiviteetit ja
              hakuasetukset.
            </li>
            <li>
              <strong>Grounding-data:</strong> enintään 12 lähialueen julkista tapahtumaa (otsikko,
              paikka, aika, ikäryhmä, hinta, pyöristetty etäisyys km) sekä tämän istunnon viestit
              (enintään 8).
            </li>
            <li>
              <strong>Ei koskaan välitetä:</strong> tarkkaa kotiosoitetta, koordinaatteja,
              sähköpostiosoitetta, toisen huoltajan tietoja tai yksityisiä chattiviestejä.
            </li>
          </ul>
          <p className="text-[11px] leading-relaxed text-[#F0EEE9]/85">
            Lue tarkemmin, miten Google käsittelee Gemini API -tietoja (maksuton vs. maksullinen
            API-taso — älä syötä arkaluonteisia henkilötietoja):{' '}
            <a
              href="https://ai.google.dev/gemini-api/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#E7F1EF] underline underline-offset-2 hover:text-white"
            >
              Gemini API Terms
              <ExternalLink aria-hidden="true" size={11} strokeWidth={2} />
            </a>{' '}
            ·{' '}
            <a
              href="/tietosuoja"
              className="font-semibold text-[#E7F1EF] underline underline-offset-2 hover:text-white"
            >
              PerhePiirin tietosuojaseloste
            </a>
          </p>
          {consentStatus === 'pending' && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => updateConsent('accepted')}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#2F5D50] px-4 py-2 text-xs font-bold text-white transition hover:brightness-110"
              >
                <ShieldCheck aria-hidden="true" size={15} strokeWidth={2} />
                Hyväksyn — ota AI-apuri käyttöön
              </button>
              <button
                type="button"
                onClick={() => updateConsent('declined')}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 py-2 text-xs font-bold text-white transition hover:bg-white/20"
              >
                <Lock aria-hidden="true" size={14} strokeWidth={2} />
                En hyväksy (estä käyttö)
              </button>
            </div>
          )}
        </div>
      ) : (
        <>

      {isConfigured === false && (
        <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          Gemini API -avainta (<code>GEMINI_API_KEY</code>) ei ole asetettu tässä ympäristössä.
        </p>
      )}

      {quotaExhausted && (
        <p role="status" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          Olet käyttänyt päivän kiintiösi ({quota.limit} promptia / 24 h).
          {quota.resetAt
            ? ` Seuraava kysymys vapautuu arviolta ${formatResetTime(quota.resetAt)}.`
            : ' Kiintiö vapautuu liukuvasti 24 tunnin jälkeen.'}
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {error}
        </p>
      )}

      {messages.length === 0 && !quotaExhausted && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-600">Kokeile esimerkiksi:</p>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={isSending || isConfigured === false}
                onClick={() => void sendPrompt(prompt)}
                className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 text-left text-xs font-semibold text-[var(--color-ink)] transition-colors hover:border-[#9E4B16] hover:bg-[var(--color-accent-soft)] disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      )}

      <div
        ref={listRef}
        role="log"
        aria-live="polite"
        aria-label="Perhepiiri AI -keskustelu"
        className="h-64 overflow-y-auto rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] p-3 space-y-2.5 text-xs"
      >
        {messages.length === 0 ? (
          <p className="pt-20 text-center text-slate-500">
            Kysy mitä tahansa pääkaupunkiseudun perhemenoista, retkistä tai arjen ideoista.
          </p>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                msg.role === 'user'
                  ? 'ml-auto rounded-br-none bg-[var(--color-accent)] text-white'
                  : 'rounded-bl-none border border-[var(--color-border)] bg-white text-slate-900'
              }`}
            >
              <div className="mb-1 flex items-center justify-between gap-2 text-[10px] opacity-80">
                <span className="font-bold">
                  {msg.role === 'user' ? displayAlias : 'Tralalero Taapero AI'}
                </span>
                {msg.model && <span className="font-mono text-[9px]">{msg.model}</span>}
              </div>
              <p className="whitespace-pre-wrap break-words">{msg.text}</p>
            </div>
          ))
        )}
        {isSending && (
          <div className="max-w-[75%] rounded-2xl rounded-bl-none border border-[var(--color-border)] bg-white px-3.5 py-2.5 text-slate-600">
            Perhepiiri AI miettii vastausta...
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <input
          type="text"
          value={input}
          disabled={isSending || quotaExhausted || isConfigured === false}
          onChange={(e) => setInput(e.target.value)}
          maxLength={1500}
          placeholder={
            quotaExhausted
              ? 'Päiväkiintiö (10/24 h) täynnä'
              : 'Kirjoita kysymys Tralalero Taaperolle...'
          }
          aria-label="Viesti Tralalero Taapero AI-apurille"
          className="min-h-11 flex-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 text-xs text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={isSending || quotaExhausted || isConfigured === false || !input.trim()}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#2F5D50] px-4 py-2 text-xs font-bold text-white transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send aria-hidden="true" size={14} strokeWidth={2} />
          <span>{isSending ? 'Lähetetään...' : 'Lähetä'}</span>
        </button>
      </form>

      {activeModel && (
        <p className="text-[10px] text-slate-500">
          Malli: <code className="font-mono">{activeModel}</code> • Käyttörajaus: max{' '}
          {quota.limit} promptia / 24 h per käyttäjä.
        </p>
      )}
        </>
      )}
    </section>
  )
}
