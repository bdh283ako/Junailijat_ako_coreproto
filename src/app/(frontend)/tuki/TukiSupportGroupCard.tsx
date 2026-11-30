'use client'

import React, { useState } from 'react'
import { ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react'

export type SupportUserRole = 'tuki' | 'admin'

export interface SupportUserItem {
  id: number
  email: string
  displayName: string | null
  role: SupportUserRole
  isActive: boolean
  addedBy: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

export interface SupportActorSummary {
  email: string
  name: string | null
  role: SupportUserRole
  via:
    | 'payload-admin'
    | 'env-allowlist'
    | 'env-domain'
    | 'db-support-user'
    | 'local-dev-bypass'
}

export interface TukiSupportGroupCardProps {
  currentActor: SupportActorSummary
  users: SupportUserItem[]
  envAllowlist?: {
    emailCount: number
    domains: string[]
  }
  onChanged: () => Promise<void>
}

export default function TukiSupportGroupCard({
  currentActor,
  users,
  envAllowlist,
  onChanged,
}: TukiSupportGroupCardProps) {
  const isAdmin = currentActor.role === 'admin'
  const [email, setEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [role, setRole] = useState<SupportUserRole>('tuki')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [message, setMessage] = useState<{
    kind: 'success' | 'error'
    text: string
  } | null>(null)

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      const res = await fetch('/api/akocoreproto-antigravity/tuki/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          displayName: displayName.trim() || null,
          role,
          notes: notes.trim() || null,
        }),
      })
      const json = (await res.json()) as { ok?: boolean; error?: string }
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`)
      setEmail('')
      setDisplayName('')
      setNotes('')
      setRole('tuki')
      setMessage({
        kind: 'success',
        text: 'Tukihenkilö lisätty / päivitetty käyttäjäryhmään.',
      })
      await onChanged()
    } catch (err) {
      setMessage({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Tukihenkilön lisäys epäonnistui.',
      })
    } finally {
      setBusy(false)
    }
  }

  async function handleToggleActive(user: SupportUserItem) {
    setBusyId(user.id)
    setMessage(null)
    try {
      const res = await fetch('/api/akocoreproto-antigravity/tuki/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: user.id, isActive: !user.isActive }),
      })
      const json = (await res.json()) as { ok?: boolean; error?: string }
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`)
      await onChanged()
    } catch (err) {
      setMessage({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Käyttäjän tilan päivitys epäonnistui.',
      })
    } finally {
      setBusyId(null)
    }
  }

  async function handleDelete(user: SupportUserItem) {
    setBusyId(user.id)
    setMessage(null)
    try {
      const res = await fetch(
        `/api/akocoreproto-antigravity/tuki/users?id=${encodeURIComponent(String(user.id))}`,
        { method: 'DELETE' },
      )
      const json = (await res.json()) as { ok?: boolean; error?: string }
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`)
      setMessage({
        kind: 'success',
        text: `Käyttäjä "${user.email}" poistettu tukiryhmästä.`,
      })
      await onChanged()
    } catch (err) {
      setMessage({
        kind: 'error',
        text:
          err instanceof Error ? err.message : 'Käyttäjän poisto epäonnistui.',
      })
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="rounded-2xl border border-[#7E7A70]/50 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-[#9E4B16]" strokeWidth={2} />
            <h2 className="font-display text-lg font-bold text-[#2E211B]">
              Tukikonsolin käyttäjäryhmä (pääsynhallinta)
            </h2>
          </div>
          <p className="mt-1 text-sm text-[#574941]">
            Pääsy <code>/tuki</code>-konsoliin ja synkronointiin on tuotannossa
            ja Vercel Preview&apos;ssä rajattu vain valtuutetuille
            tukihenkilöille: <strong>Payload Admins</strong>, ympäristön{' '}
            <code className="rounded bg-[#F0EEE9] px-1 text-xs">
              TUKI_ALLOWED_EMAILS
            </code>{' '}
            ({envAllowlist?.emailCount ?? 0} kpl)
            {envAllowlist?.domains && envAllowlist.domains.length > 0
              ? ` / TUKI_ALLOWED_DOMAINS (${envAllowlist.domains.join(', ')})`
              : ''}{' '}
            sekä alla oleva tietokannan{' '}
            <code className="rounded bg-[#F0EEE9] px-1 text-xs">
              ag_support_users
            </code>
            -ryhmä.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#7E7A70]/60 bg-[#F7F6F3] px-3 py-1 text-xs font-semibold text-[#2E211B]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#2F5D50]" strokeWidth={2} />
          Sinun roolisi: {currentActor.role} ({currentActor.via})
        </span>
      </div>

      {message && (
        <div
          role="status"
          className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            message.kind === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-rose-300 bg-rose-50 text-rose-900'
          }`}
        >
          {message.text}
        </div>
      )}

      {isAdmin && (
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="mt-4 rounded-xl border border-[#7E7A70]/50 bg-[#F7F6F3] p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-xs font-semibold text-[#574941]">
              Google-sähköposti
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tuki@esimerkki.fi"
                className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] bg-white px-3 py-2 text-sm font-normal text-[#2E211B]"
              />
            </label>

            <label className="block text-xs font-semibold text-[#574941]">
              Nimi (valinnainen)
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Esim. Maija Tuki"
                className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] bg-white px-3 py-2 text-sm font-normal text-[#2E211B]"
              />
            </label>

            <label className="block text-xs font-semibold text-[#574941]">
              Rooli
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as SupportUserRole)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] bg-white px-3 py-2 text-sm font-normal text-[#2E211B]"
              >
                <option value="tuki">Tukihenkilö (tuki)</option>
                <option value="admin">Ylläpitäjä (admin)</option>
              </select>
            </label>

            <label className="block text-xs font-semibold text-[#574941]">
              Huomio (valinnainen)
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Esim. tiimin jäsen"
                className="mt-1 min-h-11 w-full rounded-xl border border-[#7E7A70] bg-white px-3 py-2 text-sm font-normal text-[#2E211B]"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#9E4B16] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#823c10] disabled:opacity-60"
          >
            <UserPlus className="h-4 w-4" strokeWidth={2} />
            {busy ? 'Tallennetaan…' : 'Lisää / päivitä tukiryhmään'}
          </button>
        </form>
      )}

      <div className="mt-4 space-y-2">
        {users.map((u) => {
          const rowBusy = busyId === u.id
          return (
            <div
              key={u.id}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                u.isActive
                  ? 'border-[#7E7A70]/40 bg-[#F7F6F3]'
                  : 'border-stone-200 bg-stone-100 opacity-75'
              }`}
            >
              <div>
                <span className="font-semibold text-[#2E211B]">{u.email}</span>
                {u.displayName && (
                  <span className="ml-2 text-[#574941]">({u.displayName})</span>
                )}
                <span
                  className={`ml-2 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    u.role === 'admin'
                      ? 'bg-[#9E4B16] text-white'
                      : 'bg-[#9CB9B7] text-[#2E211B]'
                  }`}
                >
                  {u.role}
                </span>
                {!u.isActive && (
                  <span className="ml-2 rounded-full border border-rose-300 bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-900">
                    Pois päältä
                  </span>
                )}
                {u.notes && (
                  <div className="mt-0.5 text-[11px] text-[#574941]">
                    {u.notes}
                  </div>
                )}
              </div>

              {isAdmin && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={rowBusy}
                    onClick={() => void handleToggleActive(u)}
                    className="min-h-10 rounded-xl border border-[#7E7A70] bg-white px-3 py-1.5 text-xs font-semibold text-[#2E211B] hover:bg-[#F0EEE9] disabled:opacity-50"
                  >
                    {u.isActive ? 'Poista käytöstä' : 'Aktivoi'}
                  </button>
                  <button
                    type="button"
                    disabled={rowBusy}
                    onClick={() => void handleDelete(u)}
                    aria-label={`Poista ${u.email}`}
                    className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-rose-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-50 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                    Poista
                  </button>
                </div>
              )}
            </div>
          )
        })}

        {users.length === 0 && (
          <p className="rounded-xl border border-stone-200 bg-[#F7F6F3] p-3 text-xs text-[#574941]">
            Tietokannan <code>ag_support_users</code>-ryhmässä ei ole vielä
            erillisiä jäseniä (pääsy toimii <code>TUKI_ALLOWED_EMAILS</code>-
            ympäristömuuttujalla ja Payload Admin -tunnuksilla).
          </p>
        )}
      </div>
    </div>
  )
}
