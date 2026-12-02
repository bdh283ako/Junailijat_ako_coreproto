import 'server-only'

import config from '@payload-config'
import { getPayload } from 'payload'
import { getNonDiscoverableUserIdSet } from './akocoreproto-antigravity/db/eu-privacy-schema'
import { shouldIncludeFamilyForViewer } from './family-discoverability'

type UserIdentity = {
  id: number
  email?: string | null
  name?: string | null
  familyProfile?: unknown
}

type FamilyProfileData = {
  familyName: string
  area: string
  childrenSummary?: string
  bio?: string
}

export type FamilyDirectoryEntry = FamilyProfileData & {
  id: string
  updatedAt: string
  likedByMe: boolean
  likedMe: boolean
  isMutualMatch: boolean
  passedByMe: boolean
  matchChannelId: string
  sharedExactCoords: [number, number] | null
  hasCloseRelatives: boolean
  closeRelativesSummary: string | null
  interests: string[]
  parentDisplayName?: string
  attendingEventId?: string
  isDemo?: boolean
}

export type FamilyLikeState = {
  likedByMe: boolean
  likedMe: boolean
  isMutualMatch: boolean
  matchChannelId: string
}

export type ParticipationInput = {
  eventId: string
  eventTitle: string
  participantEmail: string
  participantName: string
  status: 'going' | 'interested'
}

export type ChatMessageInput = {
  channelId: string
  channelTitle: string
  senderEmail: string
  senderName: string
  body: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function relationId(value: unknown): string | null {
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (isRecord(value) && (typeof value.id === 'string' || typeof value.id === 'number')) {
    return String(value.id)
  }
  return null
}

function extractSharedExactCoordsForViewer(
  rawFamilyProfile: unknown,
  viewerId: string,
  isMutualMatch: boolean,
): [number, number] | null {
  if (!isMutualMatch || !isRecord(rawFamilyProfile)) return null
  const privacy = isRecord(rawFamilyProfile.privacy) ? rawFamilyProfile.privacy : null
  const allowedIds = Array.isArray(privacy?.sharedExactLocationFamilyIds)
    ? privacy.sharedExactLocationFamilyIds.filter((id): id is string => typeof id === 'string')
    : []
  if (!allowedIds.includes(viewerId)) return null

  const exact = isRecord(rawFamilyProfile.exactLocation) ? rawFamilyProfile.exactLocation : null
  if (
    exact &&
    typeof exact.lat === 'number' &&
    typeof exact.lng === 'number' &&
    Number.isFinite(exact.lat) &&
    Number.isFinite(exact.lng)
  ) {
    return [exact.lat, exact.lng]
  }
  return null
}

function extractCloseRelativesSummaryForViewer(
  rawFamilyProfile: unknown,
  isMutualMatch: boolean,
): { hasCloseRelatives: boolean; closeRelativesSummary: string | null } {
  if (!isMutualMatch || !isRecord(rawFamilyProfile)) {
    return { hasCloseRelatives: false, closeRelativesSummary: null }
  }
  const privacy = isRecord(rawFamilyProfile.privacy) ? rawFamilyProfile.privacy : null
  if (privacy?.showCloseRelativesInMatches === false) {
    return { hasCloseRelatives: false, closeRelativesSummary: null }
  }
  const rawRelatives = Array.isArray(rawFamilyProfile.closeRelatives)
    ? rawFamilyProfile.closeRelatives
    : []
  const roleCounts = new Map<string, number>()
  for (const item of rawRelatives) {
    if (!isRecord(item) || typeof item.relationLabel !== 'string') continue
    const label = item.relationLabel.trim()
    if (!label) continue
    roleCounts.set(label, (roleCounts.get(label) ?? 0) + 1)
  }
  if (roleCounts.size === 0) {
    return { hasCloseRelatives: false, closeRelativesSummary: null }
  }
  const summary = Array.from(roleCounts.entries())
    .map(([label, count]) => (count > 1 ? `${label} (${count})` : label))
    .join(', ')
  return { hasCloseRelatives: true, closeRelativesSummary: summary }
}

function extractChildrenSummary(
  rawFamilyProfile: unknown,
  isMutualMatch: boolean,
): string | undefined {
  if (!isRecord(rawFamilyProfile)) return undefined

  if (Array.isArray(rawFamilyProfile.children) && rawFamilyProfile.children.length > 0) {
    const labels: string[] = []
    for (const child of rawFamilyProfile.children) {
      if (!isRecord(child)) continue
      const ageLabel = typeof child.ageLabel === 'string' ? child.ageLabel.trim() : ''
      const ageGroup =
        typeof child.group === 'string'
          ? child.group.trim()
          : typeof child.ageGroup === 'string'
            ? child.ageGroup.trim()
            : ''
      const chosen = isMutualMatch ? ageLabel || ageGroup : ageGroup || ageLabel
      if (chosen && (isMutualMatch || !labels.includes(chosen))) {
        labels.push(chosen)
      }
    }
    if (labels.length > 0) return labels.join(', ')
  }

  if (
    typeof rawFamilyProfile.childrenSummary === 'string' &&
    rawFamilyProfile.childrenSummary.trim()
  ) {
    return rawFamilyProfile.childrenSummary.trim()
  }

  if (
    isRecord(rawFamilyProfile.filters) &&
    Array.isArray(rawFamilyProfile.filters.targetAgeGroups) &&
    rawFamilyProfile.filters.targetAgeGroups.length > 0
  ) {
    const groups = rawFamilyProfile.filters.targetAgeGroups
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim())
    if (groups.length > 0) return groups.join(', ')
  }

  return undefined
}

function extractInterests(rawFamilyProfile: unknown): string[] {
  if (!isRecord(rawFamilyProfile)) return []
  const seen = new Set<string>()
  const result: string[] = []
  const pushAll = (items: unknown) => {
    if (!Array.isArray(items)) return
    for (const item of items) {
      if (typeof item !== 'string') continue
      const trimmed = item.trim()
      if (!trimmed) continue
      const key = trimmed.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      result.push(trimmed)
    }
  }
  if (isRecord(rawFamilyProfile.defaultPreset)) {
    pushAll(rawFamilyProfile.defaultPreset.favoriteActivities)
  }
  pushAll(rawFamilyProfile.interests)
  return result
}

function extractParentDisplayNameForMatch(
  rawFamilyProfile: unknown,
  isMutualMatch: boolean,
): string | undefined {
  if (!isMutualMatch || !isRecord(rawFamilyProfile)) return undefined
  const name =
    typeof rawFamilyProfile.parentDisplayName === 'string'
      ? rawFamilyProfile.parentDisplayName.trim()
      : ''
  return name || undefined
}

function allowsSharingEventsWithMatches(rawFamilyProfile: unknown): boolean {
  if (!isRecord(rawFamilyProfile)) return false
  const privacy = isRecord(rawFamilyProfile.privacy) ? rawFamilyProfile.privacy : null
  return privacy?.shareEventsWithMatches !== false
}

function profileData(value: unknown): FamilyProfileData | null {
  if (!isRecord(value) || typeof value.familyName !== 'string' || typeof value.area !== 'string') {
    return null
  }
  return {
    familyName: value.familyName,
    area: value.area,
    ...(typeof value.childrenSummary === 'string'
      ? { childrenSummary: value.childrenSummary }
      : {}),
    ...(typeof value.bio === 'string' ? { bio: value.bio } : {}),
  }
}

function familyChannelId(firstId: string, secondId: string): string {
  return `family:${[firstId, secondId].sort().join('__')}`
}

type UserDoc = {
  id: number | string
  email?: unknown
  providerId?: unknown
  familyProfile?: unknown
}

function isMoreCanonicalUser(a: UserDoc, b: UserDoc): boolean {
  const aReal = typeof a.providerId === 'string' && !a.providerId.startsWith('legacy-demo:')
  const bReal = typeof b.providerId === 'string' && !b.providerId.startsWith('legacy-demo:')
  if (aReal !== bReal) return aReal
  const aProfile = profileData(a.familyProfile) ? 1 : 0
  const bProfile = profileData(b.familyProfile) ? 1 : 0
  if (aProfile !== bProfile) return aProfile > bProfile
  return Number(a.id) < Number(b.id)
}

async function findPair(
  payload: Awaited<ReturnType<typeof getPayload>>,
  fromId: number,
  toId: number,
) {
  const result = await payload.find({
    collection: 'family-matches',
    where: {
      and: [{ fromFamily: { equals: fromId } }, { toFamily: { equals: toId } }],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return result.docs[0] ?? null
}

export async function listFamiliesForUser(viewer: UserIdentity): Promise<FamilyDirectoryEntry[]> {
  const payload = await getPayload({ config })
  const [users, matches, participations, sqlHiddenUserIds] = await Promise.all([
    payload.find({
      collection: 'users',
      limit: 1000,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'family-matches',
      where: {
        or: [{ fromFamily: { equals: viewer.id } }, { toFamily: { equals: viewer.id } }],
      },
      limit: 2000,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'event-participations',
      where: { status: { equals: 'going' } },
      sort: '-updatedAt',
      limit: 2000,
      depth: 0,
      overrideAccess: true,
    }),
    getNonDiscoverableUserIdSet(),
  ])
  const viewerId = String(viewer.id)
  const matchByPair = new Map<string, string>()
  for (const match of matches.docs) {
    const from = relationId(match.fromFamily)
    const to = relationId(match.toFamily)
    if (from && to) matchByPair.set(`${from}__${to}`, match.status)
  }
  const latestEventByEmail = new Map<string, string>()
  for (const participation of participations.docs) {
    const email =
      typeof participation.participantEmail === 'string'
        ? participation.participantEmail.trim().toLowerCase()
        : ''
    const eventId = typeof participation.eventId === 'string' ? participation.eventId.trim() : ''
    if (email && eventId && !latestEventByEmail.has(email)) {
      latestEventByEmail.set(email, eventId)
    }
  }

  // Yksi perhe (sähköposti) näkyy pakassa vain kerran, vaikka tietokannassa
  // olisi vahingossa duplikaattitilejä (esim. legacy-demo + Google).
  // Kanoninen tili: mieluiten oikea (ei legacy-demo) providerId, sitten
  // profiilin omaava, sitten pienin id.
  const canonicalByEmail = new Map<string, (typeof users.docs)[number]>()
  for (const user of users.docs) {
    // Vanhat legacy-demo-duplikaatit eivät näy pakassa; uudet demo-seed-perheet näkyvät Demo-tägillä.
    if (typeof user.providerId === 'string' && user.providerId.startsWith('legacy-demo:')) continue
    const email = typeof user.email === 'string' ? user.email.trim().toLowerCase() : ''
    const key = email || `id:${String(user.id)}`
    const current = canonicalByEmail.get(key)
    if (!current || isMoreCanonicalUser(user, current)) canonicalByEmail.set(key, user)
  }
  const dedupedUsers = [...canonicalByEmail.values()]

  return dedupedUsers.flatMap((user) => {
    const targetId = String(user.id)
    const profile = profileData(user.familyProfile)
    if (targetId === viewerId || !profile) return []

    const outgoing = matchByPair.get(`${viewerId}__${targetId}`)
    const incoming = matchByPair.get(`${targetId}__${viewerId}`)
    const likedByMe = outgoing === 'liked' || outgoing === 'matched'
    const likedMe = incoming === 'liked' || incoming === 'matched'
    const isMutualMatch = outgoing === 'matched' && incoming === 'matched'
    if (!isMutualMatch && sqlHiddenUserIds.has(targetId)) return []
    if (!shouldIncludeFamilyForViewer(user.familyProfile, isMutualMatch)) return []

    const sharedExactCoords = extractSharedExactCoordsForViewer(
      user.familyProfile,
      viewerId,
      isMutualMatch,
    )
    const { hasCloseRelatives, closeRelativesSummary } = extractCloseRelativesSummaryForViewer(
      user.familyProfile,
      isMutualMatch,
    )
    const resolvedChildrenSummary = extractChildrenSummary(user.familyProfile, isMutualMatch)
    const interests = extractInterests(user.familyProfile)
    const parentDisplayName = extractParentDisplayNameForMatch(user.familyProfile, isMutualMatch)
    const userEmail = typeof user.email === 'string' ? user.email.trim().toLowerCase() : ''
    const attendingEventId =
      isMutualMatch && allowsSharingEventsWithMatches(user.familyProfile) && userEmail
        ? latestEventByEmail.get(userEmail)
        : undefined

    return [
      {
        id: targetId,
        ...profile,
        ...(resolvedChildrenSummary ? { childrenSummary: resolvedChildrenSummary } : {}),
        updatedAt: user.updatedAt,
        likedByMe,
        likedMe,
        isMutualMatch,
        passedByMe: outgoing === 'passed',
        matchChannelId: familyChannelId(viewerId, targetId),
        sharedExactCoords,
        hasCloseRelatives,
        closeRelativesSummary,
        interests,
        ...(parentDisplayName ? { parentDisplayName } : {}),
        ...(attendingEventId ? { attendingEventId } : {}),
        ...(user.isDemo === true ? { isDemo: true } : {}),
      },
    ]
  })
}

export async function toggleFamilyLike(
  viewer: UserIdentity,
  targetUserId: string,
): Promise<FamilyLikeState> {
  const payload = await getPayload({ config })
  const fromId = viewer.id
  const toId = Number(targetUserId)
  if (!Number.isSafeInteger(toId) || toId <= 0 || fromId === toId) {
    throw new Error('Tykkäyksen lähettäjän ja vastaanottajan tulee olla eri käyttäjiä.')
  }

  const target = await payload.findByID({
    collection: 'users',
    id: toId,
    depth: 0,
    overrideAccess: true,
  })
  if (!profileData(target.familyProfile)) {
    throw new Error('Tykkäyksen kohteen perheprofiilia ei löydy.')
  }

  const [outgoing, incoming] = await Promise.all([
    findPair(payload, fromId, toId),
    findPair(payload, toId, fromId),
  ])

  if (outgoing && (outgoing.status === 'liked' || outgoing.status === 'matched')) {
    await payload.delete({
      collection: 'family-matches',
      id: outgoing.id,
      overrideAccess: true,
    })
    if (incoming?.status === 'matched') {
      await payload.update({
        collection: 'family-matches',
        id: incoming.id,
        data: { status: 'liked' },
        overrideAccess: true,
      })
    }
  } else if (incoming && (incoming.status === 'liked' || incoming.status === 'matched')) {
    if (outgoing) {
      await payload.update({
        collection: 'family-matches',
        id: outgoing.id,
        data: { status: 'matched' },
        overrideAccess: true,
      })
    } else {
      await payload.create({
        collection: 'family-matches',
        data: { fromFamily: fromId, toFamily: toId, status: 'matched' },
        overrideAccess: true,
      })
    }
    if (incoming.status !== 'matched') {
      await payload.update({
        collection: 'family-matches',
        id: incoming.id,
        data: { status: 'matched' },
        overrideAccess: true,
      })
    }
  } else if (outgoing) {
    await payload.update({
      collection: 'family-matches',
      id: outgoing.id,
      data: { status: 'liked' },
      overrideAccess: true,
    })
  } else {
    await payload.create({
      collection: 'family-matches',
      data: { fromFamily: fromId, toFamily: toId, status: 'liked' },
      overrideAccess: true,
    })
  }

  const [nextOutgoing, nextIncoming] = await Promise.all([
    findPair(payload, fromId, toId),
    findPair(payload, toId, fromId),
  ])
  const likedByMe = nextOutgoing?.status === 'liked' || nextOutgoing?.status === 'matched'
  const likedMe = nextIncoming?.status === 'liked' || nextIncoming?.status === 'matched'
  return {
    likedByMe,
    likedMe,
    isMutualMatch: nextOutgoing?.status === 'matched' && nextIncoming?.status === 'matched',
    matchChannelId: familyChannelId(String(fromId), String(toId)),
  }
}

export async function setFamilyMatchAction(
  viewer: UserIdentity,
  targetUserId: string,
  action: 'liked' | 'passed' | 'unmatch' | 'unhide',
) {
  const payload = await getPayload({ config })
  const fromId = viewer.id
  const toId = Number(targetUserId)
  if (!Number.isSafeInteger(toId) || toId <= 0 || fromId === toId) {
    throw new Error('Virheellinen perheprofiili.')
  }
  const target = await payload.findByID({
    collection: 'users',
    id: toId,
    depth: 0,
    overrideAccess: true,
  })
  if (!profileData(target.familyProfile)) throw new Error('Perheprofiilia ei löydy.')

  const [outgoing, incoming] = await Promise.all([
    findPair(payload, fromId, toId),
    findPair(payload, toId, fromId),
  ])

  if (action === 'unhide') {
    if (outgoing && outgoing.status === 'passed') {
      await payload.delete({
        collection: 'family-matches',
        id: outgoing.id,
        overrideAccess: true,
      })
    }
    return { match: false }
  }

  if (action === 'unmatch') {
    if (outgoing) {
      await payload.delete({
        collection: 'family-matches',
        id: outgoing.id,
        overrideAccess: true,
      })
    }
    if (incoming?.status === 'matched') {
      await payload.update({
        collection: 'family-matches',
        id: incoming.id,
        data: { status: 'liked' },
        overrideAccess: true,
      })
    }
    return { match: false }
  }

  if (action === 'passed') {
    if (outgoing) {
      await payload.update({
        collection: 'family-matches',
        id: outgoing.id,
        data: { status: 'passed' },
        overrideAccess: true,
      })
    } else {
      await payload.create({
        collection: 'family-matches',
        data: { fromFamily: fromId, toFamily: toId, status: 'passed' },
        overrideAccess: true,
      })
    }
    if (incoming?.status === 'matched') {
      await payload.update({
        collection: 'family-matches',
        id: incoming.id,
        data: { status: 'liked' },
        overrideAccess: true,
      })
    }
    return { match: false }
  }

  let mutual = incoming?.status === 'liked' || incoming?.status === 'matched'

  // Demoperheille automaattinen satunnainen vastatykkäys joka 4.–6. demotykkäyksellä
  // (koskee vain isDemo === true profiileja, ei koskaan oikeita käyttäjiä).
  if (
    !mutual &&
    target.isDemo === true &&
    outgoing?.status !== 'liked' &&
    outgoing?.status !== 'matched'
  ) {
    const recentOutgoing = await payload.find({
      collection: 'family-matches',
      where: {
        and: [{ fromFamily: { equals: fromId } }, { status: { in: ['liked', 'matched'] } }],
      },
      sort: '-updatedAt',
      limit: 50,
      depth: 1,
      overrideAccess: true,
    })

    let streakSinceLastDemoMatch = 0
    for (const row of recentOutgoing.docs) {
      const targetDoc = isRecord(row.toFamily) ? row.toFamily : null
      if (!targetDoc || targetDoc.isDemo !== true) continue
      if (relationId(row.toFamily) === String(toId)) continue
      if (row.status === 'matched') break
      if (row.status === 'liked') {
        streakSinceLastDemoMatch += 1
      }
    }

    // Aito satunnainen osuma (~18 % per klikkaus, voi osua myös 2 peräkkäin)
    // + pehmeä turvakatto pitkälle kuivalle putkelle → keskimäärin joka 4.–6. osuu (~21 %).
    const attempt = streakSinceLastDemoMatch + 1
    const hitProbability = attempt >= 8 ? 1 : attempt === 7 ? 0.45 : 0.18
    const autoMatchHit = Math.random() < hitProbability

    if (autoMatchHit) {
      mutual = true
    }
  }

  const nextStatus = mutual ? 'matched' : 'liked'
  if (outgoing) {
    await payload.update({
      collection: 'family-matches',
      id: outgoing.id,
      data: { status: nextStatus },
      overrideAccess: true,
    })
  } else {
    await payload.create({
      collection: 'family-matches',
      data: { fromFamily: fromId, toFamily: toId, status: nextStatus },
      overrideAccess: true,
    })
  }
  if (mutual) {
    if (incoming) {
      if (incoming.status !== 'matched') {
        await payload.update({
          collection: 'family-matches',
          id: incoming.id,
          data: { status: 'matched' },
          overrideAccess: true,
        })
      }
    } else {
      await payload.create({
        collection: 'family-matches',
        data: { fromFamily: toId, toFamily: fromId, status: 'matched' },
        overrideAccess: true,
      })
    }
  }
  return { match: mutual }
}

export async function resetPassedMatches(viewer: UserIdentity) {
  const payload = await getPayload({ config })
  const result = await payload.find({
    collection: 'family-matches',
    where: {
      and: [{ fromFamily: { equals: viewer.id } }, { status: { equals: 'passed' } }],
    },
    limit: 2000,
    depth: 0,
    overrideAccess: true,
  })
  await Promise.all(
    result.docs.map((match) =>
      payload.delete({
        collection: 'family-matches',
        id: match.id,
        overrideAccess: true,
      }),
    ),
  )
  return result.docs.length
}

export async function getParticipationSummary(
  participantEmail: string,
  eventIds?: readonly string[],
) {
  const payload = await getPayload({ config })
  const normalizedEmail = participantEmail.trim().toLowerCase()
  const eventFilter = eventIds?.length ? [{ eventId: { in: [...eventIds] } }] : []
  const [own, allGoing] = await Promise.all([
    payload.find({
      collection: 'event-participations',
      where: {
        and: [{ participantEmail: { equals: normalizedEmail } }, ...eventFilter],
      },
      limit: 5000,
      sort: '-updatedAt',
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'event-participations',
      where: {
        and: [{ status: { equals: 'going' } }, ...eventFilter],
      },
      limit: 5000,
      depth: 0,
      overrideAccess: true,
    }),
  ])
  const countsByEventId: Record<string, number> = Object.create(null) as Record<string, number>
  for (const participation of allGoing.docs) {
    countsByEventId[participation.eventId] = (countsByEventId[participation.eventId] ?? 0) + 1
  }
  return {
    docs: own.docs,
    joinedEventIds: Array.from(
      new Set(
        own.docs
          .filter((participation) => participation.status === 'going')
          .map((participation) => participation.eventId),
      ),
    ),
    countsByEventId,
  }
}

export async function upsertParticipation(input: ParticipationInput) {
  const payload = await getPayload({ config })
  const existing = await payload.find({
    collection: 'event-participations',
    where: {
      and: [
        { eventId: { equals: input.eventId } },
        { participantEmail: { equals: input.participantEmail } },
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (existing.docs[0]) {
    return {
      doc: await payload.update({
        collection: 'event-participations',
        id: existing.docs[0].id,
        data: input,
        overrideAccess: true,
      }),
      created: false,
    }
  }
  return {
    doc: await payload.create({
      collection: 'event-participations',
      data: input,
      overrideAccess: true,
    }),
    created: true,
  }
}

export async function removeParticipation(eventId: string, participantEmail: string) {
  const payload = await getPayload({ config })
  const existing = await payload.find({
    collection: 'event-participations',
    where: {
      and: [
        { eventId: { equals: eventId } },
        { participantEmail: { equals: participantEmail.trim().toLowerCase() } },
      ],
    },
    limit: 100,
    depth: 0,
    overrideAccess: true,
  })
  await Promise.all(
    existing.docs.map((doc) =>
      payload.delete({
        collection: 'event-participations',
        id: doc.id,
        overrideAccess: true,
      }),
    ),
  )
  return existing.docs.length
}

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
