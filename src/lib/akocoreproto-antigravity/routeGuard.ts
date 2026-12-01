import 'server-only'

import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'

export type GuardSecretEnvName =
  | 'ADMIN_SYNC_SECRET'
  | 'FEEDS_SYNC_SECRET'
  | 'CRON_SECRET'

export interface GuardOptions {
  /**
   * Require a valid `Authorization: Bearer <SECRET>` header.
   * Defaults to `true` (strict fail-closed for sync, AI, and email routes).
   */
  requireBearer?: boolean
  /**
   * Allow requests without a Bearer token when `x-vercel-ip-country` matches
   * an allowed country (defaults to `FI`, overridable via `AG_ALLOWED_COUNTRIES`).
   */
  allowFinlandWithoutBearer?: boolean
  /**
   * Ordered list of server environment variables checked for a matching Bearer secret.
   * Defaults to `['ADMIN_SYNC_SECRET', 'FEEDS_SYNC_SECRET', 'CRON_SECRET']`.
   */
  secretEnvNames?: readonly GuardSecretEnvName[]
  /**
   * Optional explicit country allowlist (ISO 3166-1 alpha-2, e.g. `['FI']`).
   * Overrides `AG_ALLOWED_COUNTRIES` when provided.
   */
  allowedCountries?: readonly string[]
  /**
   * Allow requests without Vercel geo headers when `NODE_ENV === 'development'`.
   * Applies only when `allowFinlandWithoutBearer` is `true` or `requireBearer` is `false`.
   * Defaults to `true`.
   */
  bypassInDevelopment?: boolean
}

export type RouteGuardDecision =
  | {
      allowed: true
      reason: 'valid-bearer' | 'development-bypass' | 'allowed-country'
      country?: string
    }
  | {
      allowed: false
      status: 401 | 403
      reason: 'missing-or-invalid-bearer' | 'country-blocked'
      country?: string
    }

const DEFAULT_SECRET_ENV_NAMES: readonly GuardSecretEnvName[] = [
  'ADMIN_SYNC_SECRET',
  'FEEDS_SYNC_SECRET',
  'CRON_SECRET',
]

function safeTokenMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

function resolveConfiguredSecrets(
  secretEnvNames: readonly GuardSecretEnvName[],
): string[] {
  const secrets: string[] = []
  for (const name of secretEnvNames) {
    const val = process.env[name]?.trim()
    if (val) secrets.push(val)
  }
  return secrets
}

function resolveAllowedCountries(
  explicit?: readonly string[],
): Set<string> {
  if (explicit && explicit.length > 0) {
    return new Set(explicit.map((c) => c.trim().toUpperCase()).filter(Boolean))
  }
  const fromEnv = process.env.AG_ALLOWED_COUNTRIES?.trim()
  if (fromEnv) {
    const parsed = fromEnv
      .split(',')
      .map((c) => c.trim().toUpperCase())
      .filter(Boolean)
    if (parsed.length > 0) return new Set(parsed)
  }
  return new Set(['FI'])
}

function extractBearerToken(request: Request): string {
  const authHeader = request.headers.get('authorization')?.trim() ?? ''
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim()
  }
  return ''
}

/**
 * Pure decision evaluator for API route access (Bearer secret + Vercel country header).
 * Never exposes secrets or internal configuration in its return value.
 */
export function evaluateRouteGuard(
  request: Request,
  options: GuardOptions = {},
): RouteGuardDecision {
  const {
    requireBearer = true,
    allowFinlandWithoutBearer = false,
    secretEnvNames = DEFAULT_SECRET_ENV_NAMES,
    allowedCountries,
    bypassInDevelopment = true,
  } = options

  // 1. Valid Bearer secret always passes (works from VS Code, scripts, and Vercel Cron)
  const bearerToken = extractBearerToken(request)
  if (bearerToken.length > 0) {
    const configuredSecrets = resolveConfiguredSecrets(secretEnvNames)
    if (configuredSecrets.some((expected) => safeTokenMatch(bearerToken, expected))) {
      return { allowed: true, reason: 'valid-bearer' }
    }
  }

  // 2. Strict Bearer-only mode fails closed immediately with 401
  if (requireBearer && !allowFinlandWithoutBearer) {
    return {
      allowed: false,
      status: 401,
      reason: 'missing-or-invalid-bearer',
    }
  }

  // 3. Local development has no `x-vercel-ip-country` header
  if (bypassInDevelopment && process.env.NODE_ENV === 'development') {
    return { allowed: true, reason: 'development-bypass' }
  }

  // 4. Country allowlist check via Vercel's trusted edge header (`x-vercel-ip-country`)
  const country = (request.headers.get('x-vercel-ip-country') ?? '').trim().toUpperCase()
  const allowlist = resolveAllowedCountries(allowedCountries)
  if (allowFinlandWithoutBearer && country && allowlist.has(country)) {
    return { allowed: true, reason: 'allowed-country', country }
  }

  return {
    allowed: false,
    status: 403,
    reason: 'country-blocked',
    ...(country ? { country } : {}),
  }
}

/**
 * Guard helper for Next.js App Router route handlers.
 * Returns `null` when allowed, or a `401` / `403` `NextResponse` to return immediately.
 */
export function guardApiRoute(
  request: Request,
  options: GuardOptions = {},
): NextResponse | null {
  const decision = evaluateRouteGuard(request, options)
  if (decision.allowed) return null

  return NextResponse.json(
    {
      ok: false,
      error: decision.status === 401 ? 'Unauthorized' : 'Forbidden',
    },
    {
      status: decision.status,
      headers: { 'Cache-Control': 'no-store' },
    },
  )
}
