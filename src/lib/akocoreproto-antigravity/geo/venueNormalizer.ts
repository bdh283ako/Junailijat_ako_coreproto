import {
  PKS_AREAS,
  PKS_CITIES,
  PKS_CITY_ALIASES,
  PKS_CITY_CENTERS,
  findNearestPksArea,
  isPksCityName,
  type LatLngTuple,
  type PksAreaEntry,
  type PksCityName,
} from '@/lib/perhepiiri/pksAreas'
import { resolveCoordsTuple } from '@/lib/perhepiiri/mapGeoResolver'
import { stripHtml } from '../classification'
import {
  KAINUU_CITY_CENTERS,
  KAINUU_MUNICIPALITIES,
  KAINUU_OUTER_BOUNDS,
  type KainuuCityName,
} from '../regions'
import type { CanonicalVenue, GeoConfidence } from '../types'

interface GeoBoundingBox {
  minLat: number
  maxLat: number
  minLon: number
  maxLon: number
}

/**
 * Outer geographic bounding box for the Helsinki Capital Region (PKS):
 * Helsinki, Espoo, Vantaa, and Kauniainen.
 */
export const PKS_OUTER_BOUNDS: GeoBoundingBox = {
  minLat: 59.95,
  maxLat: 60.42,
  minLon: 24.45,
  maxLon: 25.28,
}

/**
 * Per-municipality bounding boxes with a ~1.5 km border tolerance so legitimate
 * border venues are accepted while cross-municipality geocoding errors are caught.
 */
const MUNICIPALITY_BOUNDS: Record<PksCityName, GeoBoundingBox> = {
  Helsinki: { minLat: 59.95, maxLat: 60.31, minLon: 24.78, maxLon: 25.28 },
  Espoo: { minLat: 60.05, maxLat: 60.39, minLon: 24.45, maxLon: 24.86 },
  Vantaa: { minLat: 60.22, maxLat: 60.42, minLon: 24.72, maxLon: 25.22 },
  Kauniainen: { minLat: 60.19, maxLat: 60.24, minLon: 24.67, maxLon: 24.78 },
}

const MAX_DISTANCE_TO_PKS_AREA_KM = 15
const MAX_WRONG_MUNICIPALITY_MARGIN_KM = 4.5
const MAX_DISTRICT_MATCH_DISTANCE_KM = 5.5
const INVALID_COORDS_SENTINEL: LatLngTuple = [Number.NaN, Number.NaN]

export interface RawVenueInput {
  name?: string | null
  streetAddress?: string | null
  postalCode?: string | null
  municipality?: string | null
  district?: string | null
  /** Standard lat/lon or [lat, lon] coordinate object/tuple. */
  coords?: unknown
  /** Explicit GeoJSON [lon, lat] coordinate pair (used by Linked Events and Lähellä.fi). */
  geoJsonCoordinates?: unknown
  /** Optional free-text hints used ONLY for deterministic PKS municipality/district matching when municipality is missing. Never used to fabricate street addresses. */
  municipalityHintText?: string | null
  sourceRef?: string | null
}

export interface CoordinateValidationResult {
  valid: boolean
  withinPks: boolean
  matchesMunicipality: boolean
  reason?:
    | 'missing'
    | 'non-finite'
    | 'null-island'
    | 'outside-pks-bounds'
    | 'too-far-from-pks-areas'
    | 'wrong-municipality'
  nearestArea?: PksAreaEntry
  nearestDistanceKm?: number
}

function haversineDistanceKm(a: LatLngTuple, b: LatLngTuple): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const earthRadiusKm = 6371
  const dLat = toRad(b[0] - a[0])
  const dLon = toRad(b[1] - a[1])
  const latA = toRad(a[0])
  const latB = toRad(b[0])
  const sinLat = Math.sin(dLat / 2)
  const sinLon = Math.sin(dLon / 2)
  const h = sinLat * sinLat + Math.cos(latA) * Math.cos(latB) * sinLon * sinLon
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
}

function isInsideBox(lat: number, lon: number, box: GeoBoundingBox): boolean {
  return (
    lat >= box.minLat &&
    lat <= box.maxLat &&
    lon >= box.minLon &&
    lon <= box.maxLon
  )
}

function escapeRegExp(value: string): string {
  return value.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')
}

function matchesWordInText(textLower: string, alias: string): boolean {
  const cleanAlias = alias.trim().toLowerCase()
  if (!cleanAlias) return false
  const escaped = escapeRegExp(cleanAlias)
  const stemMatch = cleanAlias.match(/^(.*?)([aäeioöy])$/)
  if (stemMatch && cleanAlias.length >= 4) {
    const base = escapeRegExp(stemMatch[1])
    const vowel = escapeRegExp(stemMatch[2])
    const pattern = `(?:^|[^a-zäöå0-9_-])(?:${escaped}|${base}${vowel}(?:ssa|ssä|lla|llä|sta|stä|lle|lta|ltä|an|än|en|in|hun|hyn|hon|hön|seen|tiin|na|nä)?)(?:$|[^a-zäöå0-9_-])`
    return new RegExp(pattern, 'i').test(textLower)
  }
  return new RegExp(
    `(?:^|[^a-zäöå0-9_-])${escaped}(?:$|[^a-zäöå0-9_-])`,
    'i',
  ).test(textLower)
}

/**
 * Deterministic normalization of a raw municipality string to a canonical PKS municipality.
 * Returns null if the string is empty or does not represent one of the four PKS municipalities.
 */
export function normalizePksMunicipality(raw: unknown): PksCityName | null {
  if (typeof raw !== 'string') return null
  const clean = stripHtml(raw).trim()
  if (!clean) return null
  if (isPksCityName(clean)) return clean

  const lower = clean.toLowerCase()
  for (const city of PKS_CITIES) {
    if (PKS_CITY_ALIASES[city].some((alias) => matchesWordInText(lower, alias))) {
      return city
    }
  }
  if (matchesWordInText(lower, 'grani')) return 'Kauniainen'
  return null
}

/**
 * Deterministic normalization of a raw municipality string to a Kainuu (Kajaani region) municipality.
 */
export function normalizeKainuuMunicipality(raw: unknown): KainuuCityName | null {
  if (typeof raw !== 'string') return null
  const clean = stripHtml(raw).trim()
  if (!clean) return null
  const lower = clean.toLowerCase()
  for (const city of KAINUU_MUNICIPALITIES) {
    if (matchesWordInText(lower, city)) {
      return city
    }
  }
  if (matchesWordInText(lower, 'kajana')) return 'Kajaani'
  if (matchesWordInText(lower, 'vuokatti')) return 'Sotkamo'
  return null
}

export function normalizeSupportedMunicipality(raw: unknown): string | null {
  return normalizePksMunicipality(raw) ?? normalizeKainuuMunicipality(raw)
}

export function validateKainuuCoordinates(
  lat: number,
  lon: number,
): { valid: boolean; withinKainuu: boolean } {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { valid: false, withinKainuu: false }
  }
  if (Math.abs(lat) < 0.001 && Math.abs(lon) < 0.001) {
    return { valid: false, withinKainuu: false }
  }
  const withinKainuu = isInsideBox(lat, lon, KAINUU_OUTER_BOUNDS)
  return { valid: withinKainuu, withinKainuu }
}

/**
 * Deterministic detection of a PKS municipality from unstructured text (area aliases or city names).
 */
export function detectPksMunicipalityFromText(text: string): {
  municipality: PksCityName | null
  district: string | null
} {
  const lower = stripHtml(text).toLowerCase()
  if (!lower) return { municipality: null, district: null }

  for (const area of PKS_AREAS) {
    if (area.aliases.some((alias) => matchesWordInText(lower, alias))) {
      return { municipality: area.city, district: area.name }
    }
  }

  for (const city of PKS_CITIES) {
    if (PKS_CITY_ALIASES[city].some((alias) => matchesWordInText(lower, alias))) {
      return { municipality: city, district: null }
    }
  }

  return { municipality: null, district: null }
}

/**
 * Extracts raw [lat, lon] using mapGeoResolver's parser without falling back to default coordinates.
 */
function extractRawCoordinates(input: RawVenueInput): LatLngTuple | null {
  if (Array.isArray(input.geoJsonCoordinates) && input.geoJsonCoordinates.length >= 2) {
    const lon = Number(input.geoJsonCoordinates[0])
    const lat = Number(input.geoJsonCoordinates[1])
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      const tuple = resolveCoordsTuple({ lat, lon }, INVALID_COORDS_SENTINEL)
      if (Number.isFinite(tuple[0]) && Number.isFinite(tuple[1])) {
        return tuple
      }
    }
  }

  if (input.coords !== undefined && input.coords !== null) {
    const tuple = resolveCoordsTuple(input.coords, INVALID_COORDS_SENTINEL)
    if (Number.isFinite(tuple[0]) && Number.isFinite(tuple[1])) {
      return tuple
    }
  }

  return null
}

/**
 * Validates that coordinates are finite, inside PKS geographic bounds, within reasonable
 * distance of known PKS areas, and geographically consistent with the claimed municipality.
 */
export function validatePksCoordinates(
  lat: number | null | undefined,
  lon: number | null | undefined,
  claimedMunicipality?: PksCityName | null,
): CoordinateValidationResult {
  if (lat === null || lat === undefined || lon === null || lon === undefined) {
    return {
      valid: false,
      withinPks: false,
      matchesMunicipality: false,
      reason: 'missing',
    }
  }

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return {
      valid: false,
      withinPks: false,
      matchesMunicipality: false,
      reason: 'non-finite',
    }
  }

  if (Math.abs(lat) < 0.001 && Math.abs(lon) < 0.001) {
    return {
      valid: false,
      withinPks: false,
      matchesMunicipality: false,
      reason: 'null-island',
    }
  }

  if (!isInsideBox(lat, lon, PKS_OUTER_BOUNDS)) {
    return {
      valid: false,
      withinPks: false,
      matchesMunicipality: false,
      reason: 'outside-pks-bounds',
    }
  }

  const point: LatLngTuple = [lat, lon]
  const nearestArea = findNearestPksArea(point)
  const nearestDistanceKm = nearestArea
    ? haversineDistanceKm(point, nearestArea.coords)
    : Number.POSITIVE_INFINITY

  if (!nearestArea || nearestDistanceKm > MAX_DISTANCE_TO_PKS_AREA_KM) {
    return {
      valid: false,
      withinPks: false,
      matchesMunicipality: false,
      reason: 'too-far-from-pks-areas',
      nearestArea,
      nearestDistanceKm,
    }
  }

  if (claimedMunicipality) {
    const cityBox = MUNICIPALITY_BOUNDS[claimedMunicipality]
    if (!isInsideBox(lat, lon, cityBox)) {
      return {
        valid: false,
        withinPks: true,
        matchesMunicipality: false,
        reason: 'wrong-municipality',
        nearestArea,
        nearestDistanceKm,
      }
    }

    // Kauniainen is a 6 km^2 enclave completely surrounded by Espoo, so Espoo points
    // right next to Kauniainen may be closer to Kauniainen's single centroid.
    const isEspooKauniainenEnclave =
      claimedMunicipality === 'Espoo' && nearestArea.city === 'Kauniainen'

    if (nearestArea.city !== claimedMunicipality && !isEspooKauniainenEnclave) {
      let nearestSameCityKm = Number.POSITIVE_INFINITY
      for (const area of PKS_AREAS) {
        if (area.city !== claimedMunicipality) continue
        const dist = haversineDistanceKm(point, area.coords)
        if (dist < nearestSameCityKm) nearestSameCityKm = dist
      }

      if (nearestSameCityKm - nearestDistanceKm > MAX_WRONG_MUNICIPALITY_MARGIN_KM) {
        return {
          valid: false,
          withinPks: true,
          matchesMunicipality: false,
          reason: 'wrong-municipality',
          nearestArea,
          nearestDistanceKm,
        }
      }
    }
  }

  return {
    valid: true,
    withinPks: true,
    matchesMunicipality: true,
    nearestArea,
    nearestDistanceKm,
  }
}

function cleanText(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const cleaned = stripHtml(raw).trim()
  return cleaned.length > 0 ? cleaned : null
}

function normalizePostalCode(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const digits = raw.replace(/\s+/g, '').trim()
  return /^\d{5}$/.test(digits) ? digits : null
}

function slugifyKeyPart(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function stripTrailingMunicipality(
  streetAddress: string | null,
  municipality: string | null,
): string | null {
  if (!streetAddress) return null
  if (!municipality) return streetAddress
  const escaped = escapeRegExp(municipality)
  const stripped = streetAddress
    .replace(new RegExp(`(?:,\\s*|\\s+)${escaped}$`, 'i'), '')
    .trim()
  return stripped || streetAddress
}

/**
 * Produces a deterministic deduplication key for storing and merging venues in Neon PostgreSQL.
 * Based strictly on normalized municipality + venue name + street address.
 */
export function buildVenueKey(parts: {
  name: string
  municipality: string | null
  streetAddress: string | null
}): string {
  const municipalitySlug = slugifyKeyPart(parts.municipality ?? '') || 'unknown'
  const nameSlug = slugifyKeyPart(parts.name) || 'unnamed'
  const cleanStreet = stripTrailingMunicipality(parts.streetAddress, parts.municipality)
  const streetSlug = slugifyKeyPart(cleanStreet ?? '') || 'no-address'
  return `${municipalitySlug}::${nameSlug}::${streetSlug}`
}

/**
 * Deterministically normalizes a raw venue into a CanonicalVenue:
 * - Never guesses or fabricates street addresses or postal codes.
 * - Rejects coordinates that are outside PKS or contradict the claimed municipality
 *   (setting lat/lon to null and geoConfidence to 'unverified').
 * - Uses PKS_CITY_CENTERS only when coordinates are genuinely missing and a PKS municipality is known
 *   (marking geoConfidence as 'municipality-fallback').
 */
export function normalizeVenue(input: RawVenueInput): CanonicalVenue {
  const rawName = cleanText(input.name)
  const rawMunicipality = cleanText(input.municipality)
  const rawStreet = cleanText(input.streetAddress)
  const postalCode = normalizePostalCode(input.postalCode)
  const rawDistrict = cleanText(input.district)
  const sourceRef = cleanText(input.sourceRef)

  const normalizedPksCity = normalizePksMunicipality(rawMunicipality)
  const normalizedKainuuCity = normalizedPksCity
    ? null
    : normalizeKainuuMunicipality(rawMunicipality)
  const hasExplicitUnsupportedMunicipality =
    rawMunicipality !== null && normalizedPksCity === null && normalizedKainuuCity === null

  const hintText = [rawName, rawStreet, rawDistrict, input.municipalityHintText]
    .filter((part): part is string => Boolean(part))
    .join(' ')
  const detectedFromText =
    normalizedPksCity || normalizedKainuuCity || hasExplicitUnsupportedMunicipality
      ? { municipality: normalizedPksCity, district: null }
      : detectPksMunicipalityFromText(hintText)

  let pksCity: PksCityName | null = normalizedPksCity ?? detectedFromText.municipality
  const kainuuCity: KainuuCityName | null =
    pksCity !== null
      ? null
      : normalizedKainuuCity ??
        (hasExplicitUnsupportedMunicipality ? null : normalizeKainuuMunicipality(hintText))
  let district: string | null = rawDistrict ?? detectedFromText.district

  const rawCoords = extractRawCoordinates(input)
  let lat: number | null = null
  let lon: number | null = null
  let geoConfidence: GeoConfidence = 'unverified'

  if (hasExplicitUnsupportedMunicipality) {
    // Explicit unsupported municipality (e.g. Tampere, Turku): do not fabricate coords.
    geoConfidence = 'unverified'
    lat = null
    lon = null
  } else if (kainuuCity !== null) {
    if (rawCoords !== null) {
      const kainuuCheck = validateKainuuCoordinates(rawCoords[0], rawCoords[1])
      if (kainuuCheck.valid) {
        lat = rawCoords[0]
        lon = rawCoords[1]
        geoConfidence = 'exact'
      } else {
        lat = null
        lon = null
        geoConfidence = 'unverified'
      }
    } else {
      const fallbackCenter = KAINUU_CITY_CENTERS[kainuuCity]
      lat = fallbackCenter[0]
      lon = fallbackCenter[1]
      geoConfidence = 'municipality-fallback'
    }
  } else if (rawCoords !== null) {
    const validation = validatePksCoordinates(rawCoords[0], rawCoords[1], pksCity)
    if (validation.valid) {
      lat = rawCoords[0]
      lon = rawCoords[1]
      geoConfidence = 'exact'
      if (!pksCity && validation.nearestArea) {
        pksCity = validation.nearestArea.city
      }
      if (
        !district &&
        validation.nearestArea &&
        validation.nearestArea.city === pksCity &&
        (validation.nearestDistanceKm ?? Number.POSITIVE_INFINITY) <=
          MAX_DISTRICT_MATCH_DISTANCE_KM
      ) {
        district = validation.nearestArea.name
      }
    } else {
      // Coordinates were supplied, but are outside PKS or contradict the claimed municipality.
      // Reject coordinates explicitly and flag as 'unverified'.
      lat = null
      lon = null
      geoConfidence = 'unverified'
    }
  } else if (pksCity !== null) {
    const fallbackCenter = PKS_CITY_CENTERS[pksCity]
    lat = fallbackCenter[0]
    lon = fallbackCenter[1]
    geoConfidence = 'municipality-fallback'
  } else {
    geoConfidence = 'unverified'
  }

  const municipality = pksCity ?? kainuuCity ?? rawMunicipality
  const streetAddress = stripTrailingMunicipality(rawStreet, municipality)
  const name = rawName ?? municipality ?? 'Tuntematon paikka'
  const venueKey = buildVenueKey({ name, municipality, streetAddress })

  return {
    id: venueKey,
    venueKey,
    name,
    streetAddress,
    postalCode,
    municipality,
    district,
    lat,
    lon,
    geoConfidence,
    sourceRef,
  }
}
