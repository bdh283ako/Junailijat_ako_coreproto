import 'server-only'

import { PKS_AREA_OPTIONS } from '@/app/(frontend)/akotestaa/shellproto/pksAreas'
import {
  DEFAULT_ACTIVITY_TAGS,
  inferAgeGroupsFromChildren,
  type ChildItem,
  type UserProfileState,
} from '@/app/(frontend)/akotestaa/shellproto/protoData'
import { getSharedPostgresPool } from './db/pool'

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function ageToGroup(age: number): '0-1v' | '1-3v' | '4-6v' | '7-12v' | '13+v' {
  if (age <= 1) return '0-1v'
  if (age <= 3) return '1-3v'
  if (age <= 6) return '4-6v'
  if (age <= 12) return '7-12v'
  return '13+v'
}

const FAMILY_SEEDS: {
  surname: string
  parent1: string
  parent2: string
  bioTwoParent: string
  bioSingleParent: string
}[] = [
  {
    surname: 'Korhonen',
    parent1: 'Sanna',
    parent2: 'Mikko',
    bioTwoParent: 'Ulkoilemme aktiivisesti lähimaastoissa ja käymme viikonloppuisin kirjastossa sekä leikkipuistoissa.',
    bioSingleParent: 'Yhden vanhemman arkea ja iloista menoa — seura puistoon, kirjastoon ja viikonloppuretkille tervetullutta!',
  },
  {
    surname: 'Virtanen',
    parent1: 'Antti',
    parent2: 'Laura',
    bioTwoParent: 'Tykkäämme uimahallireissuista, metsäretkistä ja rennoista kahvilahetkistä lasten ehdoilla.',
    bioSingleParent: 'Vuoroviikkoarkea ja aktiivista yhdessäoloa — etsimme rentoja perhetuttuja lähialueelta.',
  },
  {
    surname: 'Mäkinen',
    parent1: 'Johanna',
    parent2: 'Ville',
    bioTwoParent: 'Musiikki, askartelu ja pihaleikit ovat meidän juttu. Kiva tutustua alueen muihin perheisiin!',
    bioSingleParent: 'Eron jälkeen uutta verkostoa lähistöltä — lapset eri-ikäisiä ja kaikki tekeminen kiinnostaa.',
  },
  {
    surname: 'Nieminen',
    parent1: 'Katri',
    parent2: 'Juha',
    bioTwoParent: 'Viikonloppuisin suuntaamme luontopoluille tai kulttuuritapahtumiin. Eväät kulkevat aina mukana.',
    bioSingleParent: 'Yhden vanhemman koti, jossa tykätään retkistä, lautapeleistä ja helposta yhdessäolosta.',
  },
  {
    surname: 'Mäkelä',
    parent1: 'Timo',
    parent2: 'Emilia',
    bioTwoParent: 'Liikunnallinen perhe, joka viihtyy palloilukentillä, pyörälenkeillä ja leikkipuistoissa.',
    bioSingleParent: 'Isä ja lapset kaipaavat leikki- ja retkiseuraa arki-iltoihin sekä viikonloppuihin.',
  },
  {
    surname: 'Hämäläinen',
    parent1: 'Riikka',
    parent2: 'Olli',
    bioTwoParent: 'Käymme mielellämme teatterissa, museoissa ja satutunneilla — uudet kaveriperheet tervetulleita!',
    bioSingleParent: 'Äiti ja eri-ikäiset lapset etsivät mukavia perhekontakteja kulttuuri- ja puistomenoihin.',
  },
  {
    surname: 'Laine',
    parent1: 'Joonas',
    parent2: 'Henna',
    bioTwoParent: 'Rentoa perhearkea, lautapelejä sateella ja puistotreffejä aurinkoisina päivinä.',
    bioSingleParent: 'Yhden vanhemman arkea rennolla otteella — kiva nähdä lähialueen tapahtumissa!',
  },
  {
    surname: 'Heikkinen',
    parent1: 'Päivi',
    parent2: 'Samuli',
    bioTwoParent: 'Rakastamme retkiä lähimetsiin, perhekahviloita ja uimahallikäyntejä.',
    bioSingleParent: 'Aktiivinen yhden vanhemman perhe, jolla riittää virtaa retkiin ja tapahtumiin.',
  },
  {
    surname: 'Koskinen',
    parent1: 'Tiina',
    parent2: 'Markus',
    bioTwoParent: 'Arki-illat kuluvat harrastuksissa ja puistoissa; viikonloppuisin kokeilemme uusia tapahtumia.',
    bioSingleParent: 'Etsimme leppoisaa seuraa viikonlopun retkille ja lastentapahtumiin.',
  },
  {
    surname: 'Järvinen',
    parent1: 'Heikki',
    parent2: 'Noora',
    bioTwoParent: 'Kirjasto, askartelutyöpajat ja luontoretket ovat meidän suosikkeja ympäri vuoden.',
    bioSingleParent: 'Yhden vanhemman perhe — tykkäämme kirjastokäynneistä, uimisesta ja pihapeleistä.',
  },
  {
    surname: 'Lehtonen',
    parent1: 'Maria',
    parent2: 'Petri',
    bioTwoParent: 'Matalan kynnyksen puistotreffit ja yhteiset kahvihetket muiden vanhempien kanssa maistuvat aina.',
    bioSingleParent: 'Vuorovanhemmuusarkea ja halu löytää lähiseudulta mukavia perhetuttuja.',
  },
  {
    surname: 'Lehtinen',
    parent1: 'Aleksi',
    parent2: 'Kaisa',
    bioTwoParent: 'Vauhdikas porukka, joka innostuu pallopeleistä, uimisesta ja retkeilystä.',
    bioSingleParent: 'Yhden vanhemman talous — liikunta, ulkoilu ja maksuttomat menot lähellä sydäntä.',
  },
  {
    surname: 'Saarinen',
    parent1: 'Anni',
    parent2: 'Janne',
    bioTwoParent: 'Viihdymme perhekahviloissa, musiikkihetkissä ja lähialueen leikkipuistoissa.',
    bioSingleParent: 'Seuraa puistoon, kahvilaan ja pienille retkille eri-ikäisten lasten kanssa.',
  },
  {
    surname: 'Salminen',
    parent1: 'Sari',
    parent2: 'Tommi',
    bioTwoParent: 'Tykkäämme teatteriesityksistä, kirjastojen satutuokioista ja rauhallisista metsäkävelyistä.',
    bioSingleParent: 'Yhden vanhemman perhe — kulttuuri, askartelu ja luonto ovat meidän lemppareita.',
  },
  {
    surname: 'Heinonen',
    parent1: 'Tuomas',
    parent2: 'Elina',
    bioTwoParent: 'Ulkoilua joka säällä! Etsimme samanhenkisiä perheitä yhteisiin retkiin ja tapahtumiin.',
    bioSingleParent: 'Rentoa retkiseuraa ja arjen vertaistukea lähialueen perheiltä.',
  },
  {
    surname: 'Niemi',
    parent1: 'Jenni',
    parent2: 'Pekka',
    bioTwoParent: 'Lautapelit, askartelu ja uimahallit ovat viikonloppujen vakio-ohjelmaa.',
    bioSingleParent: 'Yhden vanhemman arkea — kiva saada seuraa uimahalliin ja lautapelihetkiin.',
  },
  {
    surname: 'Heikkilä',
    parent1: 'Roosa',
    parent2: 'Lasse',
    bioTwoParent: 'Päivisin puistoissa ja kerhoissa, iltaisin luetaan ja leikitään yhdessä.',
    bioSingleParent: 'Pieni ja pippurinen yhden vanhemman perhe etsii leikkiseuraa lähistöltä.',
  },
  {
    surname: 'Kinnunen',
    parent1: 'Matti',
    parent2: 'Suvi',
    bioTwoParent: 'Palloilua, luistelua ja kesäisin pyöräretkiä ympäri pääkaupunkiseutua.',
    bioSingleParent: 'Aktiivinen isä ja lapset — ulkoilu ja liikuntatapahtumat kutsuvat.',
  },
  {
    surname: 'Salonen',
    parent1: 'Outi',
    parent2: 'Ilkka',
    bioTwoParent: 'Musiikkileikit, konsertit ja kirjastoreissut ovat meillä viikoittainen rutiini.',
    bioSingleParent: 'Yhden vanhemman koti, jossa soi musiikki ja viihdytään tapahtumissa.',
  },
  {
    surname: 'Turunen',
    parent1: 'Piia',
    parent2: 'Kalle',
    bioTwoParent: 'Uudet alueella ja innokkaita tutustumaan lähialueen perheisiin sekä tapahtumiin!',
    bioSingleParent: 'Muutimme hiljattain alueelle — yhden vanhemman perhe etsii uusia perhekavereita.',
  },
  {
    surname: 'Salo',
    parent1: 'Eero',
    parent2: 'Minna',
    bioTwoParent: 'Luonto, retkieväät, perhekahvilat ja hyvä seura tekevät viikonlopusta täydellisen.',
    bioSingleParent: 'Yhden vanhemman arkea — seura retkille ja lähialueen perhetapahtumiin tervetullutta.',
  },
]

export interface DemoFamiliesSeedSummary {
  cleanedCount: number
  seededCount: number
  divorcedCount: number
  totalChildren: number
  girlsCount: number
  boysCount: number
}

function buildDemoFamilies() {
  const rng = mulberry32(20261130)
  const totalFamilies = 21
  const divorcedCount = Math.round(totalFamilies * 0.3)

  const divorcedIndices = new Set<number>(
    shuffle(
      Array.from({ length: totalFamilies }, (_, idx) => idx),
      rng,
    ).slice(0, divorcedCount),
  )

  const areaPool = shuffle(PKS_AREA_OPTIONS, rng)
  const childCounts: number[] = Array.from({ length: totalFamilies }, (_, idx) =>
    divorcedIndices.has(idx) ? 2 + Math.floor(rng() * 3) : 1 + Math.floor(rng() * 4),
  )
  const totalChildren = childCounts.reduce((sum, n) => sum + n, 0)
  const genderPool = shuffle(
    Array.from({ length: totalChildren }, (_, idx) => (idx % 2 === 0 ? 'Tyttö' : 'Poika')),
    rng,
  )
  let genderCursor = 0

  return FAMILY_SEEDS.slice(0, totalFamilies).map((seed, idx) => {
    const indexNum = String(idx + 1).padStart(2, '0')
    const isDivorced = divorcedIndices.has(idx)
    const areaOption = areaPool[idx % areaPool.length]
    const childCount = childCounts[idx]

    const ages: number[] = []
    if (isDivorced) {
      const buckets: [number, number][] = shuffle(
        [
          [1, 3],
          [4, 6],
          [7, 12],
          [13, 16],
        ],
        rng,
      )
      for (let c = 0; c < childCount; c += 1) {
        const [minAge, maxAge] = buckets[c % buckets.length]
        ages.push(minAge + Math.floor(rng() * (maxAge - minAge + 1)))
      }
    } else {
      const baseAge = 1 + Math.floor(rng() * 11)
      for (let c = 0; c < childCount; c += 1) {
        const offset = c === 0 ? 0 : Math.min(16, ages[c - 1] + 1 + Math.floor(rng() * 3))
        ages.push(c === 0 ? baseAge : offset)
      }
    }
    ages.sort((a, b) => a - b)

    const children: ChildItem[] = ages.map((age, childIdx) => {
      const gender = genderPool[genderCursor++] ?? 'Tyttö'
      return {
        id: `demo-child-${indexNum}-${childIdx + 1}`,
        ageLabel: `${gender} ${age} v`,
        group: ageToGroup(age),
      }
    })

    const inferredGroups = inferAgeGroupsFromChildren(children)
    const threeTags = shuffle(DEFAULT_ACTIVITY_TAGS, rng).slice(0, 3)

    const familyName = `${seed.surname} perhe`
      .replace(/nen perhe$/, 'sten perhe')
      .replace(/la perhe$/, 'lan perhe')
      .replace(/lä perhe$/, 'län perhe')
      .replace(/o perhe$/, 'on perhe')
      .replace(/e perhe$/, 'een perhe')
      .replace(/i perhe$/, 'en perhe')

    const bio = isDivorced ? seed.bioSingleParent : seed.bioTwoParent

    const familyProfile: UserProfileState & {
      bio: string
      childrenSummary: string
      isSingleParentDemo: boolean
    } = {
      familyName,
      parentDisplayName: seed.parent1,
      homeCity: areaOption.city,
      area: areaOption.value,
      homeCoords: [...areaOption.coords] as [number, number],
      locationSource: 'area',
      exactLocation: null,
      onboardingCompleted: true,
      children,
      closeRelatives: [],
      coParents: isDivorced
        ? []
        : [
            {
              id: `demo-coparent-${indexNum}`,
              name: seed.parent2,
              email: `demo-vanhempi2-${indexNum}@demo.junailijat.local`,
              status: 'accepted',
              invitedAt: new Date().toISOString(),
              inviteCode: `DEMO-${indexNum}`,
            },
          ],
      interests: threeTags,
      defaultPreset: {
        enabled: true,
        useChildrenAgeInference: true,
        favoriteActivities: threeTags,
        onlyFreeEvents: idx % 3 === 0,
        weekendOrEveningFocus: idx % 2 === 0,
      },
      filters: {
        maxDistanceKm: 15,
        targetCity: areaOption.city,
        targetAgeGroups: inferredGroups,
      },
      privacy: {
        discoverable: true,
        shareEventsWithMatches: true,
        showCloseRelativesInMatches: false,
        shareExactLocationAfterMatch: false,
        sharedExactLocationFamilyIds: [],
      },
      bio,
      childrenSummary: children.map((c) => c.ageLabel).join(', '),
      isSingleParentDemo: isDivorced,
    }

    return {
      providerId: `demo-seed:family-${indexNum}`,
      email: `demo-perhe-${indexNum}@demo.junailijat.local`,
      name: `${seed.parent1} (${familyName})`,
      isDivorced,
      girls: children.filter((c) => c.ageLabel.startsWith('Tyttö')).length,
      boys: children.filter((c) => c.ageLabel.startsWith('Poika')).length,
      familyProfile,
    }
  })
}

export async function cleanDemoFamiliesInSharedDb(): Promise<{ cleanedCount: number }> {
  const pool = await getSharedPostgresPool()
  await pool.query(`
    DO $$
    BEGIN
      IF to_regclass('public._family_matches_v') IS NOT NULL THEN
        DELETE FROM _family_matches_v
        WHERE version_from_family_id IN (
          SELECT id FROM users WHERE is_demo = TRUE AND provider_id LIKE 'demo-seed:%'
        )
           OR version_to_family_id IN (
          SELECT id FROM users WHERE is_demo = TRUE AND provider_id LIKE 'demo-seed:%'
        );
      END IF;
    END $$;
  `)
  await pool.query(`
    DELETE FROM family_matches
    WHERE from_family_id IN (
      SELECT id FROM users WHERE is_demo = TRUE AND provider_id LIKE 'demo-seed:%'
    )
       OR to_family_id IN (
      SELECT id FROM users WHERE is_demo = TRUE AND provider_id LIKE 'demo-seed:%'
    )
  `)
  const deleted = await pool.query<{ id: number }>(
    `DELETE FROM users WHERE is_demo = TRUE AND provider_id LIKE 'demo-seed:%' RETURNING id`,
  )
  return { cleanedCount: deleted.rows.length }
}

export async function seedDemoFamiliesInSharedDb(): Promise<DemoFamiliesSeedSummary> {
  const pool = await getSharedPostgresPool()
  const { cleanedCount } = await cleanDemoFamiliesInSharedDb()
  const families = buildDemoFamilies()

  for (const fam of families) {
    await pool.query(
      `
        INSERT INTO users (
          provider_id,
          email,
          name,
          family_profile,
          is_demo,
          created_at,
          updated_at
        )
        VALUES ($1, $2, $3, $4::jsonb, TRUE, NOW(), NOW())
        ON CONFLICT (provider_id) DO UPDATE SET
          email = EXCLUDED.email,
          name = EXCLUDED.name,
          family_profile = EXCLUDED.family_profile,
          is_demo = TRUE,
          updated_at = NOW()
      `,
      [fam.providerId, fam.email, fam.name, JSON.stringify(fam.familyProfile)],
    )
  }

  const divorcedCount = families.filter((f) => f.isDivorced).length
  const girlsCount = families.reduce((sum, f) => sum + f.girls, 0)
  const boysCount = families.reduce((sum, f) => sum + f.boys, 0)

  return {
    cleanedCount,
    seededCount: families.length,
    divorcedCount,
    totalChildren: girlsCount + boysCount,
    girlsCount,
    boysCount,
  }
}
