import type { FeedSourceId } from './types'

export type AppRegionId = 'pks' | 'kajaani'

export interface RegionBounds {
  minLat: number
  maxLat: number
  minLon: number
  maxLon: number
}

export interface AppRegionConfig {
  id: AppRegionId
  label: string
  brandDomain: string
  municipalities: readonly string[]
  allowedSources: readonly FeedSourceId[]
  defaultCenter: [number, number]
  /** Leaflet [[south, west], [north, east]] initial viewport bounds. */
  defaultViewportBounds: [[number, number], [number, number]]
  outerBounds: RegionBounds
  cityCenters: Readonly<Record<string, [number, number]>>
}

export const PKS_MUNICIPALITIES = [
  'Helsinki',
  'Espoo',
  'Vantaa',
  'Kauniainen',
] as const

export const KAINUU_MUNICIPALITIES = [
  'Kajaani',
  'Sotkamo',
  'Paltamo',
  'Kuhmo',
  'Suomussalmi',
  'Hyrynsalmi',
  'Puolanka',
  'Ristijärvi',
] as const

export type KainuuCityName = (typeof KAINUU_MUNICIPALITIES)[number]

export const KAINUU_CITY_CENTERS: Readonly<Record<KainuuCityName, [number, number]>> = {
  Kajaani: [64.2273, 27.7285],
  Sotkamo: [64.1319, 28.3836],
  Paltamo: [64.4072, 27.8386],
  Kuhmo: [64.1281, 29.5186],
  Suomussalmi: [64.8856, 28.9125],
  Hyrynsalmi: [64.6756, 28.4969],
  Puolanka: [64.8681, 27.6725],
  Ristijärvi: [64.5056, 28.2133],
}

export const KAINUU_OUTER_BOUNDS: RegionBounds = {
  minLat: 63.7,
  maxLat: 65.5,
  minLon: 26.8,
  maxLon: 30.6,
}

export const APP_REGIONS: Readonly<Record<AppRegionId, AppRegionConfig>> = {
  pks: {
    id: 'pks',
    label: 'Pääkaupunkiseutu',
    brandDomain: 'hoodeilla.fi',
    municipalities: PKS_MUNICIPALITIES,
    allowedSources: ['linked-events', 'lahella', 'seurakunnat', 'karo-eventpulse'],
    defaultCenter: [60.205, 24.938],
    defaultViewportBounds: [
      [60.136, 24.64],
      [60.31, 25.13],
    ],
    outerBounds: {
      minLat: 59.95,
      maxLat: 60.42,
      minLon: 24.45,
      maxLon: 25.28,
    },
    cityCenters: {
      Helsinki: [60.1699, 24.9384],
      Espoo: [60.2055, 24.6559],
      Vantaa: [60.2934, 25.0378],
      Kauniainen: [60.2097, 24.7282],
    },
  },
  kajaani: {
    id: 'kajaani',
    label: 'Kajaani & Kainuu',
    brandDomain: 'kylillä.fi',
    municipalities: KAINUU_MUNICIPALITIES,
    allowedSources: ['lahella', 'seurakunnat'],
    defaultCenter: [64.2273, 27.7285],
    defaultViewportBounds: [
      [64.155, 27.54],
      [64.295, 27.92],
    ],
    outerBounds: KAINUU_OUTER_BOUNDS,
    cityCenters: KAINUU_CITY_CENTERS,
  },
}

const KAJAANI_HOSTS = new Set([
  'kylillä.fi',
  'www.kylillä.fi',
  'xn--kylill-gua.fi',
  'www.xn--kylill-gua.fi',
])

export function parseAppRegionParam(raw: string | null | undefined): AppRegionId | null {
  if (!raw) return null
  const normalized = raw.trim().toLowerCase()
  if (
    normalized === 'kajaani' ||
    normalized === 'kainuu' ||
    normalized === 'kylilla' ||
    normalized === 'kylillä'
  ) {
    return 'kajaani'
  }
  if (
    normalized === 'pks' ||
    normalized === 'hoodeilla' ||
    normalized === 'helsinki'
  ) {
    return 'pks'
  }
  return null
}

/**
 * Resolves the active application region from an explicit query param or HTTP Host header.
 * `kylillä.fi` / `xn--kylill-gua.fi` resolves to `'kajaani'`; everything else defaults to `'pks'`.
 */
export function resolveRegionFromHost(
  rawHost: string | null | undefined,
  queryRegion?: string | null,
): AppRegionId {
  const fromQuery = parseAppRegionParam(queryRegion)
  if (fromQuery) return fromQuery

  if (!rawHost) return 'pks'
  const hostname = rawHost
    .split(',')[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, '')

  if (
    KAJAANI_HOSTS.has(hostname) ||
    hostname.endsWith('.kylillä.fi') ||
    hostname.endsWith('.xn--kylill-gua.fi')
  ) {
    return 'kajaani'
  }

  return 'pks'
}

/**
 * Safe browser-side region detector reading `window.location.hostname` and optional `?region=`.
 */
export function detectClientAppRegion(): AppRegionId {
  if (typeof window === 'undefined') return 'pks'
  try {
    const params = new URLSearchParams(window.location.search)
    return resolveRegionFromHost(window.location.hostname, params.get('region'))
  } catch {
    return 'pks'
  }
}

export function getAppRegionConfig(regionId: AppRegionId): AppRegionConfig {
  return APP_REGIONS[regionId]
}
