import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { getCurrentUser } from '@/lib/current-user'
import { getUserAiConsent } from '@/lib/akocoreproto-antigravity/ai-consent-db'
import { getUserAnonymousNickname } from '@/lib/akocoreproto-antigravity/anonymous-nicknames-db'
import { getSharedPostgresPool } from '@/lib/akocoreproto-antigravity/db/pool'
import { guardApiRoute } from '@/lib/akocoreproto-antigravity/routeGuard'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function extractRelationId(value: unknown): string | null {
  if (typeof value === 'number' || typeof value === 'string') return String(value)
  if (value && typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id
    if (typeof id === 'number' || typeof id === 'string') return String(id)
  }
  return null
}

/**
 * GDPR Art. 15 & Art. 20 user data export.
 * Strictly exports ONLY the authenticated user's own data (profile, own event participations,
 * minimized own match records without other families' PII, and ONLY the user's own chat messages —
 * never messages written by other users, protecting third-party rights per GDPR Art. 15(4)).
 */
export async function GET(request: NextRequest) {
  const denied = guardApiRoute(request, {
    requireBearer: false,
    allowFinlandWithoutBearer: true,
  })
  if (denied) return denied

  const viewer = await getCurrentUser()
  if (!viewer) {
    return NextResponse.json(
      { error: 'Kirjautuminen vaaditaan.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    const payload = await getPayload({ config })
    const userId = viewer.id
    const userIdStr = String(userId)
    const userEmail = (viewer.email ?? '').trim().toLowerCase()

    const [userDoc, matchesRes, participationsRes, ownMessagesRes] = await Promise.all([
      payload
        .findByID({
          collection: 'users',
          id: userId,
          depth: 0,
          overrideAccess: true,
        })
        .catch(() => null),
      payload.find({
        collection: 'family-matches',
        where: {
          or: [{ fromFamily: { equals: userId } }, { toFamily: { equals: userId } }],
        },
        limit: 500,
        depth: 0,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'event-participations',
        where: {
          participantEmail: { equals: userEmail },
        },
        limit: 500,
        depth: 0,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'chat-messages',
        where: {
          senderEmail: { equals: userEmail },
        },
        sort: 'createdAt',
        limit: 1000,
        depth: 0,
        overrideAccess: true,
      }),
    ])

    // Optional AG telemetry tables (ignore cleanly if not yet initialized)
    let aiChatUsageCount = 0
    let anonymousNicknameRecord: { nickname: string; hasChatted: boolean } | null = null
    let aiConsentRecord: { status: string; policyVersion: string; updatedAt: string | null } | null =
      null
    let emailLogEntries: Array<{
      template: string
      recipientDomain: string | null
      status: string
      createdAt: string
    }> = []

    try {
      const [nickRec, consentRec] = await Promise.all([
        getUserAnonymousNickname(userIdStr).catch(() => null),
        getUserAiConsent(userIdStr).catch(() => null),
      ])
      if (nickRec) {
        anonymousNicknameRecord = {
          nickname: nickRec.nickname,
          hasChatted: nickRec.hasChatted,
        }
      }
      if (consentRec) {
        aiConsentRecord = consentRec
      }

      const pool = await getSharedPostgresPool()
      const aiRes = await pool
        .query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt FROM ag_ai_chat_usage WHERE user_id = $1`,
          [userIdStr],
        )
        .catch(() => null)
      if (aiRes?.rows[0]) {
        aiChatUsageCount = Number.parseInt(aiRes.rows[0].cnt, 10) || 0
      }

      const emailRes = await pool
        .query<{
          template: string
          recipient_domain: string | null
          status: string
          created_at: Date | string
        }>(
          `SELECT template, recipient_domain, status, created_at
           FROM ag_email_log
           WHERE user_id = $1
           ORDER BY created_at DESC
           LIMIT 200`,
          [userIdStr],
        )
        .catch(() => null)
      if (emailRes?.rows) {
        emailLogEntries = emailRes.rows.map((r) => ({
          template: r.template,
          recipientDomain: r.recipient_domain,
          status: r.status,
          createdAt:
            r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        }))
      }
    } catch {
      // Optional AG tables unavailable — continue export cleanly
    }

    const exportPayload = {
      schema: 'perhepiiri-gdpr-export/v1',
      exportedAt: new Date().toISOString(),
      privacyNote:
        'Tämä vienti sisältää vain omat henkilötietosi, omat tapahtumailmoittautumisesi, minimoidut omat mätsimerkintäsi sekä vain itse lähettämäsi viestit (GDPR 15 art. 4 kohta: muiden käyttäjien viestejä ja henkilötietoja ei luovuteta).',
      account: {
        id: userIdStr,
        email: viewer.email,
        name: viewer.name,
        createdAt: (userDoc as { createdAt?: string } | null)?.createdAt ?? null,
        updatedAt: (userDoc as { updatedAt?: string } | null)?.updatedAt ?? null,
      },
      familyProfile: (userDoc as { familyProfile?: unknown } | null)?.familyProfile ?? null,
      eventParticipations: participationsRes.docs.map((doc) => ({
        eventId: doc.eventId,
        eventTitle: doc.eventTitle,
        status: doc.status,
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt,
      })),
      familyMatches: matchesRes.docs.map((doc) => {
        const fromId = extractRelationId(doc.fromFamily)
        const toId = extractRelationId(doc.toFamily)
        const direction = fromId === userIdStr ? 'outgoing' : 'incoming'
        const counterpartRef = fromId === userIdStr ? toId : fromId
        return {
          direction,
          counterpartFamilyRef: counterpartRef ? `family-${counterpartRef}` : null,
          status: doc.status,
          createdAt: doc.createdAt,
          updatedAt: doc.updatedAt,
        }
      }),
      ownChatMessages: ownMessagesRes.docs.map((doc) => ({
        channelId: doc.channelId,
        channelTitle: doc.channelTitle,
        channelScope:
          typeof doc.channelId === 'string' && doc.channelId.startsWith('family:')
            ? 'family-match'
            : 'event-or-community',
        senderName: doc.senderName,
        body: doc.body,
        createdAt: doc.createdAt,
      })),
      serviceUsage: {
        aiAssistantPromptsRecorded: aiChatUsageCount,
        aiConsent: aiConsentRecord,
        anonymousNickname: anonymousNicknameRecord,
        transactionalEmailLogs: emailLogEntries,
      },
    }

    const dateStamp = new Date().toISOString().slice(0, 10)
    return new NextResponse(JSON.stringify(exportPayload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="perhepiiri-omat-tiedot-${dateStamp}.json"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    console.error('GET /api/akocoreproto-antigravity/gdpr/export error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Omien tietojen vienti epäonnistui.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
