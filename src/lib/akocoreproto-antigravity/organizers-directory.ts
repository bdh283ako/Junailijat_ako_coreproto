export type OrganizerKind = 'seurakunta' | 'organizer'

export interface ParishDirectoryEntry {
  organizerKey: string
  name: string
  municipality: 'Helsinki' | 'Espoo' | 'Vantaa' | 'Kauniainen'
  district: string
  lat: number
  lon: number
  url: string
  /** Optional match aliases used to associate live events with this parish. */
  aliases?: string[]
}

export interface OrganizerSummary {
  organizerKey: string
  organizerName: string
  organizerKind: OrganizerKind
  municipality: string | null
  district?: string | null
  url?: string | null
  lat?: number | null
  lon?: number | null
  distanceKm?: number | null
  upcomingEventCount: number
  isFavorite?: boolean
}

export interface FavoriteOrganizerRecord {
  organizerKey: string
  organizerName: string
  organizerKind: OrganizerKind
  municipality: string | null
  createdAt: string
}

export function slugifyOrganizerName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/å/g, 'a')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

export function inferOrganizerKind(
  source?: string | null,
  organizerName?: string | null,
): OrganizerKind {
  if (source === 'seurakunnat') return 'seurakunta'
  const lower = (organizerName ?? '').toLowerCase()
  if (
    lower.includes('seurakunt') ||
    lower.includes('församling') ||
    lower.includes('forsamling') ||
    lower.includes('kirkko')
  ) {
    return 'seurakunta'
  }
  return 'organizer'
}

export function normalizeOrganizerKey(
  organizerName: string,
  kind: OrganizerKind = 'organizer',
): string {
  const slug = slugifyOrganizerName(organizerName) || 'tuntematon'
  const prefix = kind === 'seurakunta' ? 'seurakunta' : 'org'
  return `${prefix}:${slug}`
}

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(R * c * 10) / 10
}

/**
 * Curated deterministic directory of Capital Region (Pääkaupunkiseutu) local parishes
 * with verified church/parish coordinates so distance-filtered nearby parish discovery
 * always works accurately around any home address.
 */
export const CAPITAL_REGION_PARISHES: readonly ParishDirectoryEntry[] = [
  // Helsinki
  {
    organizerKey: 'seurakunta:toolon-seurakunta',
    name: 'Töölön seurakunta',
    municipality: 'Helsinki',
    district: 'Töölö',
    lat: 60.1795,
    lon: 24.9226,
    url: 'https://www.helsinginseurakunnat.fi/seurakunnat/toolo',
    aliases: ['töölön seurakunta', 'tempeliaukio', 'temppeliaukio', 'meilahti'],
  },
  {
    organizerKey: 'seurakunta:tuomiokirkkoseurakunta',
    name: 'Helsingin tuomiokirkkoseurakunta',
    municipality: 'Helsinki',
    district: 'Kruununhaka / Keskusta',
    lat: 60.1704,
    lon: 24.9522,
    url: 'https://www.helsinginseurakunnat.fi/seurakunnat/tuomiokirkkoseurakunta',
    aliases: ['tuomiokirkkoseurakunta', 'tuomiokirkko', 'suomenlinna'],
  },
  {
    organizerKey: 'seurakunta:kallion-seurakunta',
    name: 'Kallion seurakunta',
    municipality: 'Helsinki',
    district: 'Kallio',
    lat: 60.1841,
    lon: 24.9493,
    url: 'https://www.helsinginseurakunnat.fi/seurakunnat/kallio',
    aliases: ['kallion seurakunta', 'kallion kirkko', 'alppila'],
  },
  {
    organizerKey: 'seurakunta:paavalin-seurakunta',
    name: 'Paavalin seurakunta',
    municipality: 'Helsinki',
    district: 'Vallila / Hermanni',
    lat: 60.1972,
    lon: 24.9602,
    url: 'https://www.helsinginseurakunnat.fi/seurakunnat/paavali',
    aliases: ['paavalin seurakunta', 'paavalinkirkko'],
  },
  {
    organizerKey: 'seurakunta:lauttasaaren-seurakunta',
    name: 'Lauttasaaren seurakunta',
    municipality: 'Helsinki',
    district: 'Lauttasaari',
    lat: 60.1584,
    lon: 24.8698,
    url: 'https://www.helsinginseurakunnat.fi/seurakunnat/lauttasaari',
    aliases: ['lauttasaaren seurakunta', 'lauttasaaren kirkko'],
  },
  {
    organizerKey: 'seurakunta:haagan-seurakunta',
    name: 'Haagan seurakunta',
    municipality: 'Helsinki',
    district: 'Haaga / Huopalahti',
    lat: 60.2145,
    lon: 24.8927,
    url: 'https://www.helsinginseurakunnat.fi/seurakunnat/haaga',
    aliases: ['haagan seurakunta', 'huopalahden kirkko'],
  },
  {
    organizerKey: 'seurakunta:kanelanmaen-seurakunta',
    name: 'Kannelmäen seurakunta',
    municipality: 'Helsinki',
    district: 'Kannelmäki',
    lat: 60.2442,
    lon: 24.8768,
    url: 'https://www.helsinginseurakunnat.fi/seurakunnat/kannelmaki',
    aliases: ['kannelmäen seurakunta', 'kannelmäen kirkko'],
  },
  {
    organizerKey: 'seurakunta:oulunkylan-seurakunta',
    name: 'Oulunkylän seurakunta',
    municipality: 'Helsinki',
    district: 'Oulunkylä / Käpylä',
    lat: 60.2291,
    lon: 24.9672,
    url: 'https://www.helsinginseurakunnat.fi/seurakunnat/oulunkyla',
    aliases: ['oulunkylän seurakunta', 'oulunkylän kirkko', 'käpylän kirkko'],
  },
  {
    organizerKey: 'seurakunta:pakilan-seurakunta',
    name: 'Pakilan seurakunta',
    municipality: 'Helsinki',
    district: 'Pakila / Paloheinä',
    lat: 60.2441,
    lon: 24.9389,
    url: 'https://www.helsinginseurakunnat.fi/seurakunnat/pakila',
    aliases: ['pakilan seurakunta', 'hyvän paimenen kirkko'],
  },
  {
    organizerKey: 'seurakunta:malmin-seurakunta',
    name: 'Malmin seurakunta',
    municipality: 'Helsinki',
    district: 'Malmi / Pukinmäki / Tapulikaupunki',
    lat: 60.2512,
    lon: 25.0085,
    url: 'https://www.helsinginseurakunnat.fi/seurakunnat/malmi',
    aliases: ['malmin seurakunta', 'malmin kirkko', 'viikin kirkko'],
  },
  {
    organizerKey: 'seurakunta:herttoniemen-seurakunta',
    name: 'Herttoniemen seurakunta',
    municipality: 'Helsinki',
    district: 'Herttoniemi / Kulosaari / Myllypuro',
    lat: 60.2016,
    lon: 25.0378,
    url: 'https://www.helsinginseurakunnat.fi/seurakunnat/herttoniemi',
    aliases: ['herttoniemen seurakunta', 'herttoniemen kirkko', 'myllypuron kirkko'],
  },
  {
    organizerKey: 'seurakunta:roihuvuoren-seurakunta',
    name: 'Roihuvuoren seurakunta',
    municipality: 'Helsinki',
    district: 'Roihuvuori / Laajasalo',
    lat: 60.1977,
    lon: 25.0604,
    url: 'https://www.helsinginseurakunnat.fi/seurakunnat/roihuvuori',
    aliases: ['roihuvuoren seurakunta', 'roihuvuoren kirkko', 'laajasalon kirkko'],
  },
  {
    organizerKey: 'seurakunta:vuosaaren-seurakunta',
    name: 'Vuosaaren seurakunta',
    municipality: 'Helsinki',
    district: 'Vuosaari',
    lat: 60.2134,
    lon: 25.1404,
    url: 'https://www.helsinginseurakunnat.fi/seurakunnat/vuosaari',
    aliases: ['vuosaaren seurakunta', 'vuosaaren kirkko'],
  },
  {
    organizerKey: 'seurakunta:helsingin-seurakunnat',
    name: 'Helsingin seurakunnat',
    municipality: 'Helsinki',
    district: 'Helsinki (yhteiset)',
    lat: 60.1708,
    lon: 24.9414,
    url: 'https://www.helsinginseurakunnat.fi/tapahtumat',
    aliases: ['helsingin seurakunnat'],
  },
  // Espoo
  {
    organizerKey: 'seurakunta:tapiolan-seurakunta',
    name: 'Tapiolan seurakunta',
    municipality: 'Espoo',
    district: 'Tapiola',
    lat: 60.1763,
    lon: 24.8087,
    url: 'https://www.espoonseurakunnat.fi/tapiolan-seurakunta',
    aliases: ['tapiolan seurakunta', 'tapiolan kirkko'],
  },
  {
    organizerKey: 'seurakunta:leppavaaran-seurakunta',
    name: 'Leppävaaran seurakunta',
    municipality: 'Espoo',
    district: 'Leppävaara',
    lat: 60.2225,
    lon: 24.8124,
    url: 'https://www.espoonseurakunnat.fi/leppavaaran-seurakunta',
    aliases: ['leppävaaran seurakunta', 'leppävaaran kirkko'],
  },
  {
    organizerKey: 'seurakunta:olarin-seurakunta',
    name: 'Olarin seurakunta',
    municipality: 'Espoo',
    district: 'Olari / Matinkylä',
    lat: 60.1722,
    lon: 24.7591,
    url: 'https://www.espoonseurakunnat.fi/olarin-seurakunta',
    aliases: ['olarin seurakunta', 'olarin kirkko', 'matinkappeli'],
  },
  {
    organizerKey: 'seurakunta:espoonlahden-seurakunta',
    name: 'Espoonlahden seurakunta',
    municipality: 'Espoo',
    district: 'Espoonlahti / Soukka',
    lat: 60.1489,
    lon: 24.6512,
    url: 'https://www.espoonseurakunnat.fi/espoonlahden-seurakunta',
    aliases: ['espoonlahden seurakunta', 'espoonlahden kirkko', 'soukan kappeli'],
  },
  {
    organizerKey: 'seurakunta:espoon-tuomiokirkkoseurakunta',
    name: 'Espoon tuomiokirkkoseurakunta',
    municipality: 'Espoo',
    district: 'Espoon keskus',
    lat: 60.2094,
    lon: 24.6524,
    url: 'https://www.espoonseurakunnat.fi/espoon-tuomiokirkkoseurakunta',
    aliases: ['espoon tuomiokirkkoseurakunta', 'espoon tuomiokirkko'],
  },
  {
    organizerKey: 'seurakunta:espoon-seurakunnat',
    name: 'Espoon seurakunnat',
    municipality: 'Espoo',
    district: 'Espoo (yhteiset)',
    lat: 60.2055,
    lon: 24.6559,
    url: 'https://www.espoonseurakunnat.fi/tapahtumat',
    aliases: ['espoon seurakunnat', 'esbo församlingar'],
  },
  // Vantaa
  {
    organizerKey: 'seurakunta:tikkurilan-seurakunta',
    name: 'Tikkurilan seurakunta',
    municipality: 'Vantaa',
    district: 'Tikkurila',
    lat: 60.2932,
    lon: 25.0404,
    url: 'https://www.vantaanseurakunnat.fi/tikkurilan-seurakunta',
    aliases: ['tikkurilan seurakunta', 'tikkurilan kirkko'],
  },
  {
    organizerKey: 'seurakunta:vantaankosken-seurakunta',
    name: 'Vantaankosken seurakunta',
    municipality: 'Vantaa',
    district: 'Myyrmäki / Martinlaakso',
    lat: 60.2644,
    lon: 24.8535,
    url: 'https://www.vantaanseurakunnat.fi/vantaankosken-seurakunta',
    aliases: ['vantaankosken seurakunta', 'myyrmäen kirkko', 'kivistön kirkko'],
  },
  {
    organizerKey: 'seurakunta:hakunilan-seurakunta',
    name: 'Hakunilan seurakunta',
    municipality: 'Vantaa',
    district: 'Hakunila / Länsimäki',
    lat: 60.2772,
    lon: 25.1035,
    url: 'https://www.vantaanseurakunnat.fi/hakunilan-seurakunta',
    aliases: ['hakunilan seurakunta', 'hakunilan kirkko'],
  },
  {
    organizerKey: 'seurakunta:korson-seurakunta',
    name: 'Korson seurakunta',
    municipality: 'Vantaa',
    district: 'Korso',
    lat: 60.3514,
    lon: 25.0752,
    url: 'https://www.vantaanseurakunnat.fi/korson-seurakunta',
    aliases: ['korson seurakunta', 'korson kirkko'],
  },
  {
    organizerKey: 'seurakunta:rekolan-seurakunta',
    name: 'Rekolan seurakunta',
    municipality: 'Vantaa',
    district: 'Rekola / Koivukylä',
    lat: 60.3304,
    lon: 25.0695,
    url: 'https://www.vantaanseurakunnat.fi/rekolan-seurakunta',
    aliases: ['rekolan seurakunta', 'rekolan pyhän andreaan kirkko'],
  },
  {
    organizerKey: 'seurakunta:hameenkylan-seurakunta',
    name: 'Hämeenkylän seurakunta',
    municipality: 'Vantaa',
    district: 'Hämeenkylä / Pähkinärinne',
    lat: 60.2692,
    lon: 24.7995,
    url: 'https://www.vantaanseurakunnat.fi/hameenkylan-seurakunta',
    aliases: ['hämeenkylän seurakunta', 'hämeenkylän kirkko'],
  },
  {
    organizerKey: 'seurakunta:vantaan-seurakunnat',
    name: 'Vantaan seurakunnat',
    municipality: 'Vantaa',
    district: 'Vantaa (yhteiset)',
    lat: 60.2934,
    lon: 25.0378,
    url: 'https://www.vantaanseurakunnat.fi/tapahtumat',
    aliases: ['vantaan seurakunnat', 'vanda svenska församling'],
  },
  // Kauniainen
  {
    organizerKey: 'seurakunta:kauniaisten-seurakunta',
    name: 'Kauniaisten seurakunta',
    municipality: 'Kauniainen',
    district: 'Kauniainen',
    lat: 60.2102,
    lon: 24.7289,
    url: 'https://www.kauniaistenseurakunta.fi/tapahtumat',
    aliases: ['kauniaisten seurakunta', 'kauniaisten kirkko', 'grankulla svenska församling'],
  },
] as const

export interface ResolvedEventOrganizer {
  organizerKey: string
  organizerName: string
  organizerKind: OrganizerKind
  municipality: string | null
  url: string | null
}

/**
 * Resolves a consistent organizer identity from any event record.
 * Falls back cleanly when upstream feed omits organizerName.
 */
export function resolveEventOrganizer(event: {
  organizerName?: string | null
  organizerUrl?: string | null
  source?: string | null
  city?: string | null
  venue?: string | null
}): ResolvedEventOrganizer | null {
  const rawName = event.organizerName?.trim() || ''
  const city = event.city?.trim() || null

  // Match against known parish directory first (handles aliases/exact parish names)
  const searchBlob = `${rawName} ${event.venue ?? ''}`.toLowerCase()
  if (event.source === 'seurakunnat' || inferOrganizerKind(event.source, rawName) === 'seurakunta') {
    if (rawName) {
      const exactKey = normalizeOrganizerKey(rawName, 'seurakunta')
      const exactDir = CAPITAL_REGION_PARISHES.find(
        (p) =>
          p.organizerKey === exactKey ||
          p.name.toLowerCase() === rawName.toLowerCase() ||
          p.aliases?.some((a) => a === rawName.toLowerCase()),
      )
      if (exactDir) {
        return {
          organizerKey: exactDir.organizerKey,
          organizerName: exactDir.name,
          organizerKind: 'seurakunta',
          municipality: exactDir.municipality,
          url: event.organizerUrl?.trim() || exactDir.url,
        }
      }
      return {
        organizerKey: exactKey,
        organizerName: rawName,
        organizerKind: 'seurakunta',
        municipality: city,
        url: event.organizerUrl?.trim() || null,
      }
    }

    const venueMatch = CAPITAL_REGION_PARISHES.find((p) =>
      p.aliases?.some((a) => searchBlob.includes(a)),
    )
    if (venueMatch) {
      return {
        organizerKey: venueMatch.organizerKey,
        organizerName: venueMatch.name,
        organizerKind: 'seurakunta',
        municipality: venueMatch.municipality,
        url: event.organizerUrl?.trim() || venueMatch.url,
      }
    }

    const fallbackName =
      city === 'Espoo'
        ? 'Espoon seurakunnat'
        : city === 'Vantaa'
          ? 'Vantaan seurakunnat'
          : city === 'Kauniainen'
            ? 'Kauniaisten seurakunta'
            : 'Helsingin seurakunnat'
    return {
      organizerKey: normalizeOrganizerKey(fallbackName, 'seurakunta'),
      organizerName: fallbackName,
      organizerKind: 'seurakunta',
      municipality: city,
      url: event.organizerUrl?.trim() || null,
    }
  }

  if (rawName) {
    const kind = inferOrganizerKind(event.source, rawName)
    return {
      organizerKey: normalizeOrganizerKey(rawName, kind),
      organizerName: rawName,
      organizerKind: kind,
      municipality: city,
      url: event.organizerUrl?.trim() || null,
    }
  }

  if (event.source === 'lahella') {
    return {
      organizerKey: 'org:lahella-fi',
      organizerName: 'Lähellä.fi-toimija',
      organizerKind: 'organizer',
      municipality: city,
      url: event.organizerUrl?.trim() || 'https://www.lahella.fi/',
    }
  }

  if (event.source === 'kauniainen-web') {
    return {
      organizerKey: 'org:kauniaisten-kaupunki',
      organizerName: 'Kauniaisten kaupunki',
      organizerKind: 'organizer',
      municipality: 'Kauniainen',
      url: event.organizerUrl?.trim() || 'https://www.kauniainen.fi/',
    }
  }

  if (city) {
    const fallbackOrg = `${city} · Tapahtumajärjestäjä`
    return {
      organizerKey: normalizeOrganizerKey(fallbackOrg, 'organizer'),
      organizerName: fallbackOrg,
      organizerKind: 'organizer',
      municipality: city,
      url: event.organizerUrl?.trim() || null,
    }
  }

  return null
}
