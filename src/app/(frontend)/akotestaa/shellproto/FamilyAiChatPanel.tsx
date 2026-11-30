'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { RotateCcw, Send, Sparkles } from 'lucide-react'
import type { FamilyEvent, UserProfileState } from './protoData'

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
}

const QUICK_PROMPTS = [
  'Mitä kivaa tekemistä meidän perheelle löytyy läheltä lähipäivinä?',
  'Ehdota 3 maksutonta retki- tai ulkoiluideaa lastemme ikäisille.',
  'Auta kirjoittamaan rento esittelyviesti uudelle perhemätsille.',
] as const

function formatResetTime(iso: string | null): string {
  if (!iso) return ''
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return ''
  return parsed.toLocaleString('fi-FI', { dateStyle: 'short', timeStyle: 'short' })
}

export function FamilyAiChatPanel({ profile, nearbyEvents }: FamilyAiChatPanelProps) {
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
  const listRef = useRef<HTMLDivElement>(null)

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
          configured?: boolean
          model?: string
        }
        if (cancelled) return
        if (data.quota) setQuota(data.quota)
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
  }, [])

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
    if (!text || isSending || quota.remaining <= 0) return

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
              Perhepiiri AI (Gemini)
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
            Kysy vinkkejä oman perheprofiilisi mukaan
          </h2>
          <p className="text-[11px] text-slate-600">
            Konteksti profiilistasi:{' '}
            <strong>
              {contextSummaryParts.length > 0
                ? contextSummaryParts.join(' • ')
                : 'Perustiedot'}
            </strong>
            . Tarkkaa kotiosoitetta ei lähetetä tekoälylle.
          </p>
        </div>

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
                  {msg.role === 'user' ? profile.familyName || 'Sinä' : 'Perhepiiri AI'}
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
              : 'Kirjoita kysymys Perhepiiri AI:lle...'
          }
          aria-label="Viesti Perhepiiri AI:lle"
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
    </section>
  )
}
