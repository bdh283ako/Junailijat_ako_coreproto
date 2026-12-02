import 'server-only'

import config from '@payload-config'
import { getPayload } from 'payload'
import type { ParticipationInput } from './postgres-app-shared'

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
