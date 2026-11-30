'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { signIn } from 'next-auth/react'
import { ArrowLeft, Lock, LogIn, LogOut, ShieldAlert } from 'lucide-react'
import { signOutInPlace } from '@/lib/app-session-browser'

export interface TukiAccessGateProps {
  reason: 'unauthenticated' | 'forbidden'
  email: string | null
  callbackUrl: string
}

export default function TukiAccessGate({
  reason,
  email,
  callbackUrl,
}: TukiAccessGateProps) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [errorText, setErrorText] = useState<string | null>(null)

  async function handleGoogleSignIn() {
    setBusy(true)
    setErrorText(null)
    try {
      await signIn('google', { redirectTo: callbackUrl })
    } catch {
      setErrorText('Google-kirjautuminen ei onnistunut. Yritä uudelleen.')
      setBusy(false)
    }
  }

  async function handleSignOut() {
    setBusy(true)
    setErrorText(null)
    try {
      await signOutInPlace(router)
      router.refresh()
    } catch {
      setErrorText('Uloskirjautuminen ei onnistunut. Yritä uudelleen.')
    } finally {
      setBusy(false)
    }
  }

  const isForbidden = reason === 'forbidden'

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto flex min-h-screen w-full max-w-2xl items-center justify-center px-4 py-10 text-[#2E211B]"
    >
      <section className="w-full rounded-2xl border border-[#7E7A70] bg-[#F0EEE9] p-6 shadow-xs sm:p-8">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-white ${
              isForbidden ? 'bg-[#A63A50]' : 'bg-[#9E4B16]'
            }`}
          >
            {isForbidden ? (
              <ShieldAlert className="h-3.5 w-3.5" strokeWidth={2} />
            ) : (
              <Lock className="h-3.5 w-3.5" strokeWidth={2} />
            )}
            Junailijat · Tuki &amp; Ylläpito
          </span>
        </div>

        <h1 className="font-display mt-3 text-2xl font-bold tracking-tight text-[#2E211B]">
          {isForbidden
            ? 'Ei käyttöoikeutta tukikonsoliin'
            : 'Kirjaudu tukikonsoliin'}
        </h1>

        {isForbidden ? (
          <div className="mt-3 space-y-2 text-sm text-[#574941]">
            <p>
              Olet kirjautunut sisään tilillä{' '}
              <strong className="text-[#2E211B]">{email ?? '—'}</strong>, mutta
              tämä tili ei kuulu sallittuun <strong>Tuki &amp; Ylläpito</strong>{' '}
              -käyttäjäryhmään.
            </p>
            <p>
              Pyydä ylläpitäjää lisäämään sähköpostiosoitteesi tukiryhmään
              (<code className="rounded bg-white px-1 text-xs">ag_support_users</code>{' '}
              tai{' '}
              <code className="rounded bg-white px-1 text-xs">
                TUKI_ALLOWED_EMAILS
              </code>
              ) tai kirjaudu sisään toisella tilillä.
            </p>
          </div>
        ) : (
          <p className="mt-3 text-sm text-[#574941]">
            Tukikonsoli on rajattu palvelun tukihenkilöille ja ylläpitäjille.
            Kirjaudu sisään Google-tilillä (joka kuuluu tukiryhmään) tai
            Payload CMS -ylläpitäjätunnuksella.
          </p>
        )}

        {errorText && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900"
          >
            {errorText}
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          {!isForbidden ? (
            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={busy}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#9E4B16] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#823c10] disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" strokeWidth={2} />
              {busy ? 'Ohjataan kirjautumiseen…' : 'Kirjaudu Google-tilillä'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              disabled={busy}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#2E211B] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#46332a] disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" strokeWidth={2} />
              {busy ? 'Kirjaudutaan ulos…' : 'Kirjaudu ulos ja vaihda tiliä'}
            </button>
          )}

          <Link
            href="/admin"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#7E7A70] bg-white px-4 py-2 text-sm font-semibold text-[#2E211B] transition hover:bg-[#F7F6F3]"
          >
            Payload Admin (/admin)
          </Link>

          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#7E7A70] bg-white px-4 py-2 text-sm font-medium text-[#2E211B] transition hover:bg-[#F7F6F3]"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={2} />
            Etusivu
          </Link>
        </div>
      </section>
    </main>
  )
}
