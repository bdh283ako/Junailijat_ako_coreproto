import { createHash } from 'node:crypto'
import { headers as nextHeaders } from 'next/headers'
import NextAuth from 'next-auth'
import Google from 'next-auth/providers/google'
import { syncGoogleUser } from '@/lib/oauth-user'
import { recordAuthAuditEvent } from '@/lib/akocoreproto-antigravity/auth-audit'
import { buildAuthCookiesConfig, SESSION_MAX_AGE } from '@/lib/session-cookie'

// Debug: tulostaa vain SHA-256-fingerprintit, ei koskaan salaisuuksien arvoja.
// Näin lokista näkee, mikä avainversio kullakin ympäristöllä on käytössä.
const fingerprint = (value: string | undefined) =>
  value ? createHash('sha256').update(value).digest('hex').slice(0, 12) : '(puuttuu)'
console.log(
  `[auth] env-check AUTH_GOOGLE_ID=${process.env.AUTH_GOOGLE_ID ?? '(puuttuu)'} AUTH_GOOGLE_SECRET=sha256:${fingerprint(process.env.AUTH_GOOGLE_SECRET)} AUTH_SECRET=sha256:${fingerprint(process.env.AUTH_SECRET)}`,
)

function isLocalhostUrl(value: string | undefined): boolean {
  if (!value) return false
  try {
    const { hostname } = new URL(value)
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1'
  } catch {
    return value.includes('localhost') || value.includes('127.0.0.1')
  }
}

// Paikallisessa kehityksessä ei sidota Auth.js:ää kiinteään localhost-porttiin (esim. :3000),
// jotta trustHost: true käyttää aina pyynnön todellista osoitetta ja porttia (:3000, :3001 jne.).
if (process.env.NODE_ENV !== 'production') {
  if (isLocalhostUrl(process.env.AUTH_URL)) {
    delete process.env.AUTH_URL
  }
  if (isLocalhostUrl(process.env.NEXTAUTH_URL)) {
    delete process.env.NEXTAUTH_URL
  }
}

// Monidomain-tuotannossa (perhepiiri.hoodeilla.fi, kylillä.fi, Vercel Preview)
// luotetaan Auth.js:n trustHost: true -asetukseen eikä pakoteta AUTH_URL-arvoa
// NEXT_PUBLIC_SITE_URL-muuttujasta, jotta Google OAuth toimii kaikilla julkisilla domaineilla.

async function detectHttpsRequest(
  req?: { headers?: Headers; url?: string; nextUrl?: { protocol?: string } },
): Promise<boolean> {
  if (req) {
    const forwardedProto = req.headers?.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase()
    if (forwardedProto) return forwardedProto === 'https'
    if (req.nextUrl?.protocol) return req.nextUrl.protocol === 'https:'
    if (req.url) return req.url.startsWith('https://')
  }
  try {
    const h = await nextHeaders()
    const forwardedProto = h.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase()
    if (forwardedProto) return forwardedProto === 'https'
    const referer = h.get('referer') ?? ''
    if (referer.startsWith('https://')) return true
  } catch {
    // Outside Next.js request context
  }
  return false
}

export const { handlers, auth, signIn, signOut } = NextAuth(async (req) => {
  const isProduction = process.env.NODE_ENV === 'production'
  const isHttps = isProduction ? true : await detectHttpsRequest(req)
  const cookies = buildAuthCookiesConfig({
    isProduction,
    isHttps,
    suffix: process.env.AUTH_COOKIE_SUFFIX,
  })

  return {
    secret: process.env.AUTH_SECRET,
    trustHost: true,
    providers: [
      Google({
        authorization: {
          params: {
            prompt: 'select_account',
          },
        },
      }),
    ],
    session: { strategy: 'jwt', maxAge: SESSION_MAX_AGE },
    cookies,
    callbacks: {
      async signIn({ account, profile }) {
        if (account?.provider !== 'google' || typeof profile?.sub !== 'string') return false

        try {
          const synced = await syncGoogleUser({
            sub: profile.sub,
            email: typeof profile.email === 'string' ? profile.email : null,
            name: typeof profile.name === 'string' ? profile.name : null,
            picture: typeof profile.picture === 'string' ? profile.picture : null,
          })
          await recordAuthAuditEvent({
            userId: synced?.id ?? null,
            email: typeof profile.email === 'string' ? profile.email : null,
            provider: 'google',
            status: 'success',
          })
        } catch (error) {
          // Logitetaan oikea virhe (esim. tietokantayhteys) näkyviin lokeihin;
          // virhe heitetään edelleen eteenpäin, jotta Auth.js käyttäytyy samoin kuin ennen.
          console.error('[auth] signIn-callback: syncGoogleUser epäonnistui:', error)
          await recordAuthAuditEvent({
            email: typeof profile.email === 'string' ? profile.email : null,
            provider: 'google',
            status: 'error',
            errorMessage: error instanceof Error ? error.message : 'syncGoogleUser epäonnistui',
          })
          throw error
        }
        return true
      },
      jwt({ token, account, profile }) {
        if (account?.provider === 'google' && typeof profile?.sub === 'string') {
          token.providerId = profile.sub
        }
        return token
      },
      session({ session, token }) {
        if (session.user) {
          session.user.id =
            typeof token.payloadUserId === 'string'
              ? token.payloadUserId
              : typeof token.sub === 'string'
                ? token.sub
                : ''
          session.user.providerId = typeof token.providerId === 'string' ? token.providerId : ''
        }
        return session
      },
    },
  }
})
