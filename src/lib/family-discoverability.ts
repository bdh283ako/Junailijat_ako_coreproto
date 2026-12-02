function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isFamilyProfileDiscoverable(familyProfile: unknown): boolean {
  if (!isRecord(familyProfile) || !isRecord(familyProfile.privacy)) return true
  return familyProfile.privacy.discoverable !== false
}

export function shouldIncludeFamilyForViewer(
  familyProfile: unknown,
  isMutualMatch: boolean,
): boolean {
  if (isMutualMatch) return true
  return isFamilyProfileDiscoverable(familyProfile)
}

export function filterDiscoverableFamilyProfiles<T extends { familyProfile?: unknown }>(
  profiles: readonly T[],
): T[] {
  return profiles.filter((profile) => isFamilyProfileDiscoverable(profile.familyProfile))
}
