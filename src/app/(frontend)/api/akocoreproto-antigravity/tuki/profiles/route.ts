import { NextRequest, NextResponse } from 'next/server'
import { getSharedPostgresPool } from '@/lib/akocoreproto-antigravity/db/pool'
import {
  ensureAuthEventsTable,
  listRecentAuthErrors,
} from '@/lib/akocoreproto-antigravity/auth-audit'
import { requireTukiApiAccess } from '@/lib/akocoreproto-antigravity/tuki-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export interface TechnicalUserProfileRecord {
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

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null
  if (value instanceof Date) return value.toISOString()
  return String(value)
}

function classifyProvider(
  providerId: string | null,
  isDemo: boolean,
): { accountType: 'google' | 'demo' | 'legacy'; providerKind: string } {
  const pid = (providerId ?? '').trim()
  if (isDemo || pid.startsWith('demo-seed:')) {
    return { accountType: 'demo', providerKind: 'demo-seed' }
  }
  if (pid.startsWith('legacy-demo:')) {
    return { accountType: 'legacy', providerKind: 'legacy-demo' }
  }
  return { accountType: 'google', providerKind: 'google-oauth' }
}

/**
 * Privacy-minimized technical user/profile inspection endpoint for `/tuki`.
 * NEVER returns street addresses, exact coordinates, children's ages/genders/names,
 * close relatives, co-parent emails, or free-text bios.
 */
export async function GET(request: NextRequest) {
  const guard = await requireTukiApiAccess(request)
  if (!guard.ok) return guard.response

  try {
    const pool = await getSharedPostgresPool()
    await ensureAuthEventsTable(pool)

    const [usersRes, matchesRes, participationsRes, authStatsRes, recentAuthErrors, aiRes, emailRes] =
      await Promise.all([
        pool.query<{
          id: number
          provider_id: string | null
          email: string | null
          name: string | null
          is_demo: boolean | null
          family_profile: Record<string, unknown> | null
          created_at: Date | string
          updated_at: Date | string
        }>(`
          SELECT id, provider_id, email, name, is_demo, family_profile, created_at, updated_at
          FROM users
          ORDER BY COALESCE(is_demo, FALSE) ASC, updated_at DESC, id DESC
          LIMIT 300
        `),
        pool
          .query<{ user_id: number; cnt: string }>(`
            SELECT uid AS user_id, COUNT(*)::text AS cnt
            FROM (
              SELECT from_family_id AS uid FROM family_matches
              UNION ALL
              SELECT to_family_id AS uid FROM family_matches
            ) m
            GROUP BY uid
          `)
          .catch(() => ({ rows: [] as { user_id: number; cnt: string }[] })),
        pool
          .query<{ participant_email: string; cnt: string }>(`
            SELECT LOWER(participant_email) AS participant_email, COUNT(*)::text AS cnt
            FROM event_participations
            GROUP BY LOWER(participant_email)
          `)
          .catch(() => ({ rows: [] as { participant_email: string; cnt: string }[] })),
        pool
          .query<{
            email: string
            last_login_at: Date | string | null
            login_count: string
            error_count: string
            last_error_at: Date | string | null
            last_error_msg: string | null
          }>(`
            SELECT
              email,
              MAX(created_at) FILTER (WHERE status = 'success') AS last_login_at,
              COUNT(*) FILTER (WHERE status = 'success')::text AS login_count,
              COUNT(*) FILTER (WHERE status = 'error')::text AS error_count,
              MAX(created_at) FILTER (WHERE status = 'error') AS last_error_at,
              (ARRAY_AGG(error_message ORDER BY created_at DESC) FILTER (WHERE status = 'error'))[1] AS last_error_msg
            FROM ag_auth_events
            WHERE email IS NOT NULL
            GROUP BY email
          `)
          .catch(() => ({ rows: [] })),
        listRecentAuthErrors(20, pool),
        pool
          .query<{ user_id: string; cnt: string }>(`
            SELECT user_id, COUNT(*)::text AS cnt
            FROM ag_ai_chat_usage
            WHERE created_at > NOW() - INTERVAL '24 hours'
            GROUP BY user_id
          `)
          .catch(() => ({ rows: [] as { user_id: string; cnt: string }[] })),
        pool
          .query<{ user_id: string; cnt: string }>(`
            SELECT user_id, COUNT(*)::text AS cnt
            FROM ag_email_log
            WHERE status IN ('sent', 'logged')
              AND created_at > NOW() - INTERVAL '24 hours'
            GROUP BY user_id
          `)
          .catch(() => ({ rows: [] as { user_id: string; cnt: string }[] })),
      ])

    const matchCountByUser = new Map<number, number>()
    for (const r of matchesRes.rows) {
      matchCountByUser.set(Number(r.user_id), Number.parseInt(r.cnt, 10) || 0)
    }

    const partCountByEmail = new Map<string, number>()
    for (const r of participationsRes.rows) {
      partCountByEmail.set(r.participant_email, Number.parseInt(r.cnt, 10) || 0)
    }

    const authByEmail = new Map<
      string,
      {
        lastLoginAt: string | null
        loginCount: number
        loginErrorCount: number
        lastLoginError: string | null
        lastLoginErrorAt: string | null
      }
    >()
    for (const r of authStatsRes.rows as Array<{
      email: string
      last_login_at: Date | string | null
      login_count: string
      error_count: string
      last_error_at: Date | string | null
      last_error_msg: string | null
    }>) {
      authByEmail.set(r.email.toLowerCase(), {
        lastLoginAt: toIso(r.last_login_at),
        loginCount: Number.parseInt(r.login_count, 10) || 0,
        loginErrorCount: Number.parseInt(r.error_count, 10) || 0,
        lastLoginError: r.last_error_msg,
        lastLoginErrorAt: toIso(r.last_error_at),
      })
    }

    const aiByUserId = new Map<string, number>()
    for (const r of aiRes.rows) {
      aiByUserId.set(r.user_id, Number.parseInt(r.cnt, 10) || 0)
    }

    const emailByUserId = new Map<string, number>()
    for (const r of emailRes.rows) {
      emailByUserId.set(r.user_id, Number.parseInt(r.cnt, 10) || 0)
    }

    const profiles: TechnicalUserProfileRecord[] = usersRes.rows.map((row) => {
      const fp =
        row.family_profile && typeof row.family_profile === 'object'
          ? row.family_profile
          : {}
      const privacy =
        fp.privacy && typeof fp.privacy === 'object'
          ? (fp.privacy as Record<string, unknown>)
          : {}
      const emailLower = row.email ? row.email.trim().toLowerCase() : null
      const { accountType, providerKind } = classifyProvider(
        row.provider_id,
        Boolean(row.is_demo),
      )
      const authInfo = emailLower ? authByEmail.get(emailLower) : undefined
      const userIdStr = String(row.id)

      return {
        id: Number(row.id),
        familyCode: `family-${row.id}`,
        email: row.email,
        displayName:
          (typeof row.name === 'string' && row.name.trim()) ||
          (typeof fp.parentDisplayName === 'string' && fp.parentDisplayName.trim()) ||
          'Nimetön käyttäjä',
        familyName:
          typeof fp.familyName === 'string' && fp.familyName.trim()
            ? fp.familyName.trim()
            : null,
        accountType,
        providerKind,
        onboardingCompleted: Boolean(fp.onboardingCompleted),
        discoverable:
          typeof privacy.discoverable === 'boolean' ? privacy.discoverable : true,
        coarseCity:
          typeof fp.homeCity === 'string' && fp.homeCity.trim()
            ? fp.homeCity.trim()
            : null,
        hasExactLocationSaved: Boolean(
          fp.exactLocation && typeof fp.exactLocation === 'object',
        ),
        childrenCount: Array.isArray(fp.children) ? fp.children.length : 0,
        matchesCount: matchCountByUser.get(Number(row.id)) ?? 0,
        participationsCount: emailLower ? (partCountByEmail.get(emailLower) ?? 0) : 0,
        aiPrompts24h: aiByUserId.get(userIdStr) ?? 0,
        emailsSent24h: emailByUserId.get(userIdStr) ?? 0,
        createdAt: toIso(row.created_at) ?? '',
        updatedAt: toIso(row.updated_at) ?? '',
        lastLoginAt: authInfo?.lastLoginAt ?? null,
        loginCount: authInfo?.loginCount ?? 0,
        loginErrorCount: authInfo?.loginErrorCount ?? 0,
        lastLoginError: authInfo?.lastLoginError ?? null,
        lastLoginErrorAt: authInfo?.lastLoginErrorAt ?? null,
      }
    })

    const summary = {
      total: profiles.length,
      realUsers: profiles.filter((p) => p.accountType === 'google').length,
      demoUsers: profiles.filter((p) => p.accountType === 'demo').length,
      legacyUsers: profiles.filter((p) => p.accountType === 'legacy').length,
      completedOnboarding: profiles.filter(
        (p) => p.accountType === 'google' && p.onboardingCompleted,
      ).length,
      recentAuthErrorsCount: recentAuthErrors.length,
    }

    return NextResponse.json(
      {
        ok: true,
        summary,
        profiles,
        recentAuthErrors,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('GET /api/akocoreproto-antigravity/tuki/profiles error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Käyttäjäprofiilien teknisten tietojen haku epäonnistui.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
