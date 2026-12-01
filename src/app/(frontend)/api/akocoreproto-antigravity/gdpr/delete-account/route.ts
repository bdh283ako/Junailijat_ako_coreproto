import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { getCurrentUser } from '@/lib/current-user'
import { getSharedPostgresPool } from '@/lib/akocoreproto-antigravity/db/pool'
import { releaseOrTombstoneAnonymousNickname } from '@/lib/akocoreproto-antigravity/anonymous-nicknames-db'
import { guardApiRoute } from '@/lib/akocoreproto-antigravity/routeGuard'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ANONYMIZED_EMAIL = 'deleted-user@anonymized.local'
const DELETED_USER_LABEL = 'Poistunut käyttäjä'

function extractRelationId(value: unknown): string | null {
  if (typeof value === 'number' || typeof value === 'string') return String(value)
  if (value && typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id
    if (typeof id === 'number' || typeof id === 'string') return String(id)
  }
  return null
}

function buildFamilyChannelId(firstId: string, secondId: string): string {
  return `family:${[firstId, secondId].sort().join('__')}`
}

/**
 * GDPR Art. 17 right to erasure:
 * - Permanently deletes user's family matches (both directions), bilateral family-match chat
 *   messages, event participations, AI/email usage logs, and the user profile record.
 * - Preserves public/event/community-room chat messages for conversation integrity, but strips
 *   senderEmail and replaces non-anonymous senderName with "Poistunut käyttäjä".
 */
export async function POST(request: NextRequest) {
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

  let confirmText = ''
  try {
    const body = (await request.json()) as { confirmText?: unknown }
    if (typeof body?.confirmText === 'string') {
      confirmText = body.confirmText.trim().toUpperCase()
    }
  } catch {
    // Missing/invalid JSON handled below
  }

  if (confirmText !== 'POISTA') {
    return NextResponse.json(
      { error: 'Vahvista profiilin poisto kirjoittamalla POISTA.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    const payload = await getPayload({ config })
    const userId = viewer.id
    const userIdStr = String(userId)
    const userEmail = (viewer.email ?? '').trim().toLowerCase()

    // 1. Collect all bilateral family match channel IDs involving this user
    const matchesRes = await payload.find({
      collection: 'family-matches',
      where: {
        or: [{ fromFamily: { equals: userId } }, { toFamily: { equals: userId } }],
      },
      limit: 1000,
      depth: 0,
      overrideAccess: true,
    })

    const familyChannelIds = new Set<string>()
    for (const doc of matchesRes.docs) {
      const fromId = extractRelationId(doc.fromFamily)
      const toId = extractRelationId(doc.toFamily)
      if (fromId && toId) {
        familyChannelIds.add(buildFamilyChannelId(fromId, toId))
      }
    }

    // 2. Find all chat messages sent by this user (to catch any family:* channels + anonymize community/event chats)
    const ownMessagesRes = await payload.find({
      collection: 'chat-messages',
      where: {
        senderEmail: { equals: userEmail },
      },
      limit: 2000,
      depth: 0,
      overrideAccess: true,
    })

    for (const msg of ownMessagesRes.docs) {
      if (typeof msg.channelId === 'string' && msg.channelId.startsWith('family:')) {
        familyChannelIds.add(msg.channelId)
      }
    }

    // 3. Delete ALL messages in bilateral family-match channels (both participants' messages in those private 1:1 threads)
    let deletedFamilyMessages = 0
    for (const channelId of familyChannelIds) {
      const deleted = await payload.delete({
        collection: 'chat-messages',
        where: { channelId: { equals: channelId } },
        overrideAccess: true,
      })
      deletedFamilyMessages += deleted.docs.length
    }

    // 4. Anonymize remaining non-family chat messages (event chats & community rooms) sent by this user
    let anonymizedCommunityMessages = 0
    for (const msg of ownMessagesRes.docs) {
      const channelId = typeof msg.channelId === 'string' ? msg.channelId : ''
      if (channelId.startsWith('family:')) continue
      const currentName = typeof msg.senderName === 'string' ? msg.senderName.trim() : ''
      const isAlreadyAnonymous = /^anonyymi/i.test(currentName)
      await payload.update({
        collection: 'chat-messages',
        id: msg.id,
        data: {
          senderEmail: ANONYMIZED_EMAIL,
          senderName: isAlreadyAnonymous ? currentName : DELETED_USER_LABEL,
        },
        overrideAccess: true,
      })
      anonymizedCommunityMessages += 1
    }

    // 5. Delete all family matches (both directions)
    const deletedMatches = await payload.delete({
      collection: 'family-matches',
      where: {
        or: [{ fromFamily: { equals: userId } }, { toFamily: { equals: userId } }],
      },
      overrideAccess: true,
    })

    // 6. Delete all event participations
    const deletedParticipations = await payload.delete({
      collection: 'event-participations',
      where: {
        participantEmail: { equals: userEmail },
      },
      overrideAccess: true,
    })

    // 7. Clean up optional AG Postgres usage/log tables
    try {
      const pool = await getSharedPostgresPool()
      await pool
        .query(`DELETE FROM ag_ai_chat_usage WHERE user_id = $1`, [userIdStr])
        .catch(() => undefined)
      await pool
        .query(`DELETE FROM ag_email_log WHERE user_id = $1`, [userIdStr])
        .catch(() => undefined)
      await pool
        .query(`DELETE FROM ag_favorite_organizers WHERE user_id = $1`, [userIdStr])
        .catch(() => undefined)
      await releaseOrTombstoneAnonymousNickname(userIdStr).catch(() => undefined)
    } catch {
      // Optional AG tables unavailable
    }

    // 8. Permanently delete the user profile record
    await payload.delete({
      collection: 'users',
      id: userId,
      overrideAccess: true,
    })

    return NextResponse.json(
      {
        ok: true,
        summary: {
          deletedMatches: deletedMatches.docs.length,
          deletedFamilyMessages,
          anonymizedCommunityMessages,
          deletedParticipations: deletedParticipations.docs.length,
        },
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('POST /api/akocoreproto-antigravity/gdpr/delete-account error:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Profiilin ja tietojen poisto epäonnistui.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
