export const SESSION_COOKIE = '__Host-authjs.session-token'
export const CSRF_COOKIE = '__Host-authjs.csrf-token'
export const SESSION_MAX_AGE = 30 * 24 * 60 * 60

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none',
  path: '/',
  partitioned: true,
} as const

/**
 * Tuotannossa käytetään aina vakioituja `__Host-`- ja `partitioned`-evästeitä.
 * Paikallisessa devissä eristetään sekä portti (`AUTH_COOKIE_SUFFIX`, esim. `ag3001`)
 * että protokolla (`http` vs `https`), jotta `:3000`, `http://:3001` ja `https://:3001`
 * eivät koskaan jaa tai sotke toistensa kirjautumis- tai CSRF-evästeitä.
 */
export function buildAuthCookiesConfig(params: {
  isProduction: boolean
  isHttps: boolean
  suffix?: string
}) {
  if (params.isProduction) {
    return {
      sessionToken: { name: SESSION_COOKIE, options: SESSION_COOKIE_OPTIONS },
      csrfToken: { name: CSRF_COOKIE, options: SESSION_COOKIE_OPTIONS },
    }
  }

  const safeSuffix = (params.suffix ?? '').replace(/[^a-zA-Z0-9_-]/g, '')
  const scope = [params.isHttps ? 'https' : 'http', safeSuffix].filter(Boolean).join('.')
  const prefix = params.isHttps ? '__Host-' : ''
  const baseOptions = params.isHttps
    ? SESSION_COOKIE_OPTIONS
    : ({
        httpOnly: true,
        secure: false,
        sameSite: 'lax',
        path: '/',
      } as const)
  const flowOptions = {
    httpOnly: true,
    secure: params.isHttps,
    sameSite: 'lax' as const,
    path: '/',
  }

  return {
    sessionToken: { name: `${prefix}authjs.${scope}.session-token`, options: baseOptions },
    csrfToken: { name: `${prefix}authjs.${scope}.csrf-token`, options: baseOptions },
    callbackUrl: { name: `${prefix}authjs.${scope}.callback-url`, options: flowOptions },
    pkceCodeVerifier: {
      name: `${prefix}authjs.${scope}.pkce`,
      options: { ...flowOptions, maxAge: 60 * 15 },
    },
    state: {
      name: `${prefix}authjs.${scope}.state`,
      options: { ...flowOptions, maxAge: 60 * 15 },
    },
    nonce: {
      name: `${prefix}authjs.${scope}.nonce`,
      options: flowOptions,
    },
  }
}
