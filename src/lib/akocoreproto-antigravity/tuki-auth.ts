import 'server-only'

import { headers as nextHeaders } from 'next/headers'
import { NextResponse, type NextRequest } from 'next/server'
import config from '@payload-config'
import { getPayload } from 'payload'
import { auth } from '@/auth'
import {
  findActiveSupportUserByEmail,
  type SupportUserRole,
} from './db/adminRepository'

export type TukiAuthVia =
  | 'payload-admin'
  | 'env-allowlist'
  | 'env-domain'
  | 'db-support-user'
  | 'local-dev-bypass'

export interface TukiActor {
  email: string
  name: string | null
  role: SupportUserRole
  via: TukiAuthVia
}

export type TukiAccessResult =
  | {
      allowed: true
      actor: TukiActor
    }
  | {
      allowed: false
      reason: 'unauthenticated' | 'forbidden'
      email: string | null
      name: string | null
    }

function parseEnvList(raw: string | undefined): string[] {
  if (!raw) return []
  return raw
    .split(/[\s,;]+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
}

export function getConfiguredEnvAllowlist(): {
  emails: string[]
  domains: string[]
} {
  return {
    emails: parseEnvList(process.env.TUKI_ALLOWED_EMAILS),
    domains: parseEnvList(process.env.TUKI_ALLOWED_DOMAINS).map((d) =>
      d.replace(/^@+/, ''),
    ),
  }
}

function isProductionOrVercel(): boolean {
  return process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL)
}

async function checkPayloadAdminSession(
  reqHeaders: Headers,
): Promise<TukiActor | null> {
  const cookieHeader = reqHeaders.get('cookie') ?? ''
  if (!cookieHeader.includes('payload-token=')) {
    return null
  }

  try {
    const payload = await getPayload({ config })
    const result = await payload.auth({ headers: reqHeaders })
    const user = result.user as
      | { collection?: string; email?: string; name?: string }
      | null
      | undefined
    if (user && user.collection === 'admins') {
      return {
        email: (user.email ?? 'payload-admin').toLowerCase(),
        name: typeof user.name === 'string' ? user.name : 'Payload Admin',
        role: 'admin',
        via: 'payload-admin',
      }
    }
  } catch (error) {
    // On isolated local dev DBs without Payload `admins` table, degrade cleanly
    // instead of crashing the entire support guard.
    console.warn(
      '[tuki-auth] Payload admin check skipped/failed:',
      error instanceof Error ? error.message : String(error),
    )
  }

  return null
}

/**
 * Evaluates whether the current caller belongs to the authorized `/tuki` support group:
 * 1. Payload CMS `admins` session (`payload-token` cookie) -> `admin`
 * 2. Auth.js Google OAuth session matching:
 *    - `TUKI_ALLOWED_EMAILS` env var -> `admin`
 *    - `TUKI_ALLOWED_DOMAINS` env var -> `tuki`
 *    - active row in `ag_support_users` PostgreSQL table -> `role` (`tuki` | `admin`)
 * 3. Strictly fail-closed in Production and Vercel Preview.
 *    Localhost dev bypass applies ONLY when `!production && !VERCEL`,
 *    `TUKI_REQUIRE_AUTH_IN_DEV !== 'true'`, and no `TUKI_ALLOWED_*` env vars are set.
 */
export async function checkTukiAccess(
  explicitHeaders?: Headers,
): Promise<TukiAccessResult> {
  const reqHeaders = explicitHeaders ?? (await nextHeaders())

  // 1. Payload CMS Admin session
  const payloadAdmin = await checkPayloadAdminSession(reqHeaders)
  if (payloadAdmin) {
    return { allowed: true, actor: payloadAdmin }
  }

  // 2. Auth.js Google OAuth session
  const { emails: allowedEmails, domains: allowedDomains } =
    getConfiguredEnvAllowlist()

  let sessionEmail: string | null = null
  let sessionName: string | null = null
  try {
    const session = await auth()
    sessionEmail = session?.user?.email?.trim().toLowerCase() || null
    sessionName = session?.user?.name?.trim() || null
  } catch (error) {
    console.warn(
      '[tuki-auth] Auth.js session check failed:',
      error instanceof Error ? error.message : String(error),
    )
  }

  if (sessionEmail) {
    if (allowedEmails.includes(sessionEmail)) {
      return {
        allowed: true,
        actor: {
          email: sessionEmail,
          name: sessionName,
          role: 'admin',
          via: 'env-allowlist',
        },
      }
    }

    const emailDomain = sessionEmail.split('@')[1] ?? ''
    if (emailDomain && allowedDomains.includes(emailDomain)) {
      return {
        allowed: true,
        actor: {
          email: sessionEmail,
          name: sessionName,
          role: 'tuki',
          via: 'env-domain',
        },
      }
    }

    try {
      const dbUser = await findActiveSupportUserByEmail(sessionEmail)
      if (dbUser) {
        return {
          allowed: true,
          actor: {
            email: dbUser.email,
            name: dbUser.displayName ?? sessionName,
            role: dbUser.role,
            via: 'db-support-user',
          },
        }
      }
    } catch (error) {
      console.warn(
        '[tuki-auth] ag_support_users lookup failed:',
        error instanceof Error ? error.message : String(error),
      )
    }

    return {
      allowed: false,
      reason: 'forbidden',
      email: sessionEmail,
      name: sessionName,
    }
  }

  // 3. Local development convenience (never active in production or Vercel)
  const enforceInDev =
    process.env.TUKI_REQUIRE_AUTH_IN_DEV?.trim().toLowerCase() === 'true' ||
    allowedEmails.length > 0 ||
    allowedDomains.length > 0

  if (!isProductionOrVercel() && !enforceInDev) {
    return {
      allowed: true,
      actor: {
        email: 'localhost-dev',
        name: 'Paikallinen kehittäjä',
        role: 'admin',
        via: 'local-dev-bypass',
      },
    }
  }

  return {
    allowed: false,
    reason: 'unauthenticated',
    email: null,
    name: null,
  }
}

export async function requireTukiApiAccess(
  request: NextRequest,
  options: { requireAdmin?: boolean } = {},
): Promise<
  { ok: true; actor: TukiActor } | { ok: false; response: NextResponse }
> {
  const access = await checkTukiAccess(request.headers)
  if (!access.allowed) {
    const status = access.reason === 'unauthenticated' ? 401 : 403
    const errorMessage =
      access.reason === 'unauthenticated'
        ? 'Kirjautuminen vaaditaan tukikonsolin rajapintaan.'
        : 'Sinulla ei ole käyttöoikeutta tukikonsolin rajapintaan.'
    return {
      ok: false,
      response: NextResponse.json(
        { error: errorMessage, reason: access.reason },
        { status, headers: { 'Cache-Control': 'no-store' } },
      ),
    }
  }

  if (options.requireAdmin && access.actor.role !== 'admin') {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            'Vain ylläpitäjäroolilla (admin) voi hallita tukiryhmän jäseniä.',
          reason: 'forbidden',
        },
        { status: 403, headers: { 'Cache-Control': 'no-store' } },
      ),
    }
  }

  return { ok: true, actor: access.actor }
}
