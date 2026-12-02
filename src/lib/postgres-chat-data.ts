import 'server-only'

import config from '@payload-config'
import { getPayload } from 'payload'
import {
  familyChannelId,
  isRecord,
  relationId,
  type ChatMessageInput,
  type UserIdentity,
} from './postgres-app-shared'

async function authorizedChannelIds(viewer: UserIdentity): Promise<Set<string>> {
  const payload = await getPayload({ config })
  const email = viewer.email?.trim().toLowerCase()
  const [matches, participations] = await Promise.all([
    payload.find({
      collection: 'family-matches',
      where: {
        and: [
          { status: { equals: 'matched' } },
          {
            or: [{ fromFamily: { equals: viewer.id } }, { toFamily: { equals: viewer.id } }],
          },
        ],
      },
      limit: 2000,
      depth: 0,
      overrideAccess: true,
    }),
    email
      ? payload.find({
          collection: 'event-participations',
          where: {
            and: [{ participantEmail: { equals: email } }, { status: { equals: 'going' } }],
          },
          limit: 5000,
          depth: 0,
          overrideAccess: true,
        })
      : Promise.resolve({ docs: [] }),
  ])
  const viewerId = String(viewer.id)
  const channels = new Set<string>()
  for (const match of matches.docs) {
    const from = relationId(match.fromFamily)
    const to = relationId(match.toFamily)
    if (!from || !to) continue
    const otherId = from === viewerId ? to : to === viewerId ? from : null
    if (otherId) channels.add(familyChannelId(viewerId, otherId))
  }
  for (const participation of participations.docs) {
    channels.add(`event:${participation.eventId}`)
  }
  return channels
}

export async function canAccessChatChannel(viewer: UserIdentity, channelId: string) {
  return (await authorizedChannelIds(viewer)).has(channelId)
}

export async function listChatMessages(channelId: string) {
  const payload = await getPayload({ config })
  const result = await payload.find({
    collection: 'chat-messages',
    where: { channelId: { equals: channelId } },
    sort: 'createdAt',
    limit: 200,
    depth: 0,
    overrideAccess: true,
  })
  return result.docs
}

export async function listChatChannels(viewer: UserIdentity) {
  const payload = await getPayload({ config })
  const allowed = await authorizedChannelIds(viewer)
  if (allowed.size === 0) return []
  const result = await payload.find({
    collection: 'chat-messages',
    where: { channelId: { in: [...allowed] } },
    sort: '-createdAt',
    limit: 5000,
    depth: 0,
    overrideAccess: true,
  })
  const channels = new Map<
    string,
    {
      channelId: string
      channelTitle: string
      lastMessage: string
      lastSenderName: string
      lastSenderEmail: string
      lastMessageAt: string
      messageCount: number
    }
  >()
  for (const message of [...result.docs].reverse()) {
    const summary = channels.get(message.channelId)
    if (summary) {
      summary.lastMessage = message.body
      summary.lastSenderName = message.senderName
      summary.lastSenderEmail = message.senderEmail
      summary.lastMessageAt = message.createdAt
      summary.messageCount += 1
    } else {
      channels.set(message.channelId, {
        channelId: message.channelId,
        channelTitle: message.channelTitle,
        lastMessage: message.body,
        lastSenderName: message.senderName,
        lastSenderEmail: message.senderEmail,
        lastMessageAt: message.createdAt,
        messageCount: 1,
      })
    }
  }
  return Array.from(channels.values()).sort((a, b) =>
    b.lastMessageAt.localeCompare(a.lastMessageAt),
  )
}

export async function appendChatMessage(input: ChatMessageInput) {
  const payload = await getPayload({ config })
  return payload.create({
    collection: 'chat-messages',
    data: input,
    overrideAccess: true,
  })
}
