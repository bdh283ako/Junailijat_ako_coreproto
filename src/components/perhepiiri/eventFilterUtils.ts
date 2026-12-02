import type { EventAgeQuickFilter } from './EventsTabPanel'

export function getAgeGroups(summary?: string): string[] {
  const normalized = (summary ?? '')
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, '')
  const matched = ['0-1v', '1-3v', '4-6v', '7-12v', '13+v'].filter((group) => {
    const digits = group.replace('v', '')
    return normalized.includes(group) || normalized.includes(digits)
  })
  if (normalized.includes('0-3')) {
    if (!matched.includes('0-1v')) matched.push('0-1v')
    if (!matched.includes('1-3v')) matched.push('1-3v')
  }
  return matched
}

export function matchesEventAgeFilter(
  ageGroup: string | undefined,
  filter: EventAgeQuickFilter,
): boolean {
  if (filter === 'all') return true
  const normalized = (ageGroup || '').toLowerCase().trim()
  const isGeneral =
    !normalized ||
    normalized.includes('kaikki ikäryhmät') ||
    normalized.includes('koko perhe') ||
    normalized.includes('kaikenikäis') ||
    normalized.includes('all ages')

  if (filter === 'all-ages') return isGeneral

  if (filter === '0-1' && (normalized.includes('vauv') || normalized.includes('baby'))) {
    return true
  }
  if (filter === '1-3' && (normalized.includes('taaper') || normalized.includes('toddler'))) {
    return true
  }
  if (filter === '13-18') {
    if (normalized.includes('nuor') || normalized.includes('tein') || normalized.includes('13+')) {
      return true
    }
  }

  const [bucketMin, bucketMax] =
    filter === '0-1'
      ? [0, 1]
      : filter === '1-3'
        ? [1, 3]
        : filter === '4-6'
          ? [4, 6]
          : filter === '7-12'
            ? [7, 12]
            : [13, 18]

  const rangeMatches = Array.from(normalized.matchAll(/(\d{1,2})\s*[-–]\s*(\d{1,2})/g))
  if (rangeMatches.length > 0) {
    return rangeMatches.some(
      (match) => Number(match[1]) <= bucketMax && Number(match[2]) >= bucketMin,
    )
  }

  const underMatch = normalized.match(/alle\s+(\d{1,2})/)
  if (underMatch) {
    return Number(underMatch[1]) >= bucketMin
  }

  const plusMatch = normalized.match(/(\d{1,2})\s*\+/)
  if (plusMatch) {
    return Number(plusMatch[1]) <= bucketMax
  }

  return false
}
