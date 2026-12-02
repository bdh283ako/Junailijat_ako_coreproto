export type UserIdentity = {
  id: number
  email?: string | null
  name?: string | null
  familyProfile?: unknown
}

export type FamilyProfileData = {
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

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function relationId(value: unknown): string | null {
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (isRecord(value) && (typeof value.id === 'string' || typeof value.id === 'number')) {
    return String(value.id)
  }
  return null
}

export function familyChannelId(firstId: string, secondId: string): string {
  return `family:${[firstId, secondId].sort().join('__')}`
}
