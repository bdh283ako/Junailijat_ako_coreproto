import {
  DEFAULT_PKS_CITY,
  isPksCityName,
  PKS_CITIES,
  PKS_CITY_CENTERS,
  resolvePksAreaOption,
  type PksCityName,
} from '@/lib/perhepiiri/pksAreas'
import type { calcFamilyMatch, FamilyProfile } from '@/lib/perhepiiri/protoData'

export interface ApiFamilyProfile {
  id: string
  familyName: string
  area: string
  childrenSummary?: string
  bio?: string
  updatedAt: string
  likedByMe: boolean
  likedMe: boolean
  isMutualMatch: boolean
  passedByMe: boolean
  matchChannelId: string
  sharedExactCoords?: [number, number] | null
  hasCloseRelatives?: boolean
  closeRelativesSummary?: string
  interests?: string[]
  parentDisplayName?: string
  attendingEventId?: string
  isDemo?: boolean
}

export type ScoredApiFamily = FamilyProfile &
  ApiFamilyProfile & {
    distanceKm: number
    match: ReturnType<typeof calcFamilyMatch>
  }

export function parseApiFamily(value: unknown): ApiFamilyProfile {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Perheprofiilin vastaus ei kelpaa.')
  }
  const record = value as Record<string, unknown>
  if (
    typeof record.id !== 'string' ||
    typeof record.familyName !== 'string' ||
    typeof record.area !== 'string' ||
    typeof record.updatedAt !== 'string' ||
    typeof record.likedByMe !== 'boolean' ||
    typeof record.likedMe !== 'boolean' ||
    typeof record.isMutualMatch !== 'boolean' ||
    typeof record.passedByMe !== 'boolean' ||
    typeof record.matchChannelId !== 'string' ||
    (record.childrenSummary !== undefined && typeof record.childrenSummary !== 'string') ||
    (record.bio !== undefined && typeof record.bio !== 'string')
  ) {
    throw new Error('Perheprofiilin vastaus sisältää virheellisiä kenttiä.')
  }
  const rawShared = record.sharedExactCoords
  const sharedExactCoords: [number, number] | null =
    Array.isArray(rawShared) &&
    rawShared.length === 2 &&
    typeof rawShared[0] === 'number' &&
    typeof rawShared[1] === 'number' &&
    Number.isFinite(rawShared[0]) &&
    Number.isFinite(rawShared[1])
      ? [rawShared[0], rawShared[1]]
      : null

  return {
    id: record.id,
    familyName: record.familyName,
    area: record.area,
    updatedAt: record.updatedAt,
    likedByMe: record.likedByMe,
    likedMe: record.likedMe,
    isMutualMatch: record.isMutualMatch,
    passedByMe: record.passedByMe,
    matchChannelId: record.matchChannelId,
    sharedExactCoords,
    hasCloseRelatives: record.hasCloseRelatives === true,
    ...(typeof record.closeRelativesSummary === 'string'
      ? { closeRelativesSummary: record.closeRelativesSummary }
      : {}),
    interests: Array.isArray(record.interests)
      ? record.interests.filter((item): item is string => typeof item === 'string')
      : [],
    ...(typeof record.parentDisplayName === 'string'
      ? { parentDisplayName: record.parentDisplayName }
      : {}),
    ...(typeof record.attendingEventId === 'string'
      ? { attendingEventId: record.attendingEventId }
      : {}),
    isDemo: record.isDemo === true,
    ...(typeof record.childrenSummary === 'string'
      ? { childrenSummary: record.childrenSummary }
      : {}),
    ...(typeof record.bio === 'string' ? { bio: record.bio } : {}),
  }
}

export function areApiFamilyProfilesEqual(
  current: ApiFamilyProfile[],
  next: ApiFamilyProfile[],
): boolean {
  return (
    current.length === next.length &&
    current.every((family, index) => {
      const candidate = next[index]
      return (
        family.id === candidate.id &&
        family.familyName === candidate.familyName &&
        family.area === candidate.area &&
        family.childrenSummary === candidate.childrenSummary &&
        family.bio === candidate.bio &&
        family.updatedAt === candidate.updatedAt &&
        family.likedByMe === candidate.likedByMe &&
        family.likedMe === candidate.likedMe &&
        family.isMutualMatch === candidate.isMutualMatch &&
        family.passedByMe === candidate.passedByMe &&
        family.matchChannelId === candidate.matchChannelId &&
        family.sharedExactCoords?.[0] === candidate.sharedExactCoords?.[0] &&
        family.sharedExactCoords?.[1] === candidate.sharedExactCoords?.[1] &&
        family.hasCloseRelatives === candidate.hasCloseRelatives &&
        family.closeRelativesSummary === candidate.closeRelativesSummary &&
        family.parentDisplayName === candidate.parentDisplayName &&
        family.attendingEventId === candidate.attendingEventId &&
        family.isDemo === candidate.isDemo &&
        (family.interests ?? []).join('|') === (candidate.interests ?? []).join('|')
      )
    })
  )
}

export function getCoarseCity(area: string, fallbackCity: string): PksCityName {
  const resolvedArea = resolvePksAreaOption(area)
  if (resolvedArea) return resolvedArea.city
  const normalized = area.toLowerCase()
  return (
    PKS_CITIES.find((city) => normalized.includes(city.toLowerCase())) ??
    (isPksCityName(fallbackCity) ? fallbackCity : DEFAULT_PKS_CITY)
  )
}

export function getFamilyMapCoords(
  family: Pick<ApiFamilyProfile, 'id' | 'area'>,
  city: PksCityName,
): [number, number] {
  const resolvedArea =
    resolvePksAreaOption(family.area) ??
    (family.id === 'bdh283' ? resolvePksAreaOption('Espoo • Leppävaara') : undefined)
  return resolvedArea?.coords ?? PKS_CITY_CENTERS[city]
}
