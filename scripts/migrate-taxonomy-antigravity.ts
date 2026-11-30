/**
 * Päivittää olemassa olevan Antigravity-PostgreSQL-kannan uuteen yhtenäiseen taksonomiaan
 * (5 + 1 kanonista ikäryhmää sis. Vauvat 0–1v + 14 PTV/OKM/YSO-teemaa):
 *  1. Uudelleenluokittelee `ag_events`-taulun `age_group`, `age_groups` ja `tags`-kentät.
 *  2. Normalisoi olemassa olevien `users`-profiilien `family_profile`-tunnisteet (säilyttäen käyttäjän omat valinnat).
 *
 * Ajo (paikallinen tai DATABASE_URL-ympäristömuuttujalla):
 *   npx tsx scripts/migrate-taxonomy-antigravity.ts
 */
import { createRequire } from 'node:module'
import {
  classifyCanonicalAgeLabels,
  classifyCanonicalThemeTags,
} from '../src/lib/akocoreproto-antigravity/classification'
import {
  normalizeProfile,
} from '../src/app/(frontend)/akotestaa/shellproto/protoData'

const require = createRequire(import.meta.url)
const { Client } = require('pg') as {
  Client: new (opts: { connectionString: string }) => {
    connect: () => Promise<void>
    query: <T = Record<string, unknown>>(
      sql: string,
      params?: unknown[],
    ) => Promise<{ rows: T[] }>
    end: () => Promise<void>
  }
}

const DEFAULT_AG_DB_URL =
  'postgresql://junailijat:junailijat-local-only@localhost:5432/junailijat_antigravity'

async function main() {
  const connectionString =
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    DEFAULT_AG_DB_URL

  const client = new Client({ connectionString })
  await client.connect()

  try {
    // 1. Re-classify ag_events age_group, age_groups, and canonical theme tags
    const eventsRes = await client.query<{
      id: string
      source: string
      title: string
      description: string | null
      age_group: string | null
      age_groups: string[] | null
      tags: string[] | null
      is_free: boolean | null
    }>(
      `SELECT id, source, title, description, age_group, age_groups, tags, is_free
       FROM ag_events`,
    )

    let updatedEvents = 0
    for (const evt of eventsRes.rows) {
      const existingTags = Array.isArray(evt.tags) ? evt.tags : []
      const existingAgeGroups = Array.isArray(evt.age_groups) ? evt.age_groups : []
      const nextAgeGroups = classifyCanonicalAgeLabels({
        ageValues: [evt.age_group, ...existingAgeGroups, ...existingTags],
        contextText: `${evt.title} ${evt.description ?? ''}`,
      })
      const nextThemeTags = classifyCanonicalThemeTags([
        evt.title,
        evt.description ?? '',
        ...existingTags,
      ])
      const preservedMetaTags = existingTags.filter(
        (t) =>
          t === evt.source ||
          t.startsWith('linked-events') ||
          t === 'kirkontapahtumat' ||
          t === 'Lähde: Lähellä.fi' ||
          t === 'Maksuton' ||
          t === 'Maksullinen',
      )
      const nextTags = Array.from(
        new Set([
          ...preservedMetaTags,
          ...(evt.is_free ? ['Maksuton'] : []),
          ...nextAgeGroups,
          ...nextThemeTags,
        ]),
      )
      const nextAgeGroup = nextAgeGroups.join(', ')

      await client.query(
        `UPDATE ag_events
         SET age_group = $2,
             age_groups = $3::text[],
             tags = $4::text[],
             updated_at = NOW()
         WHERE id = $1`,
        [evt.id, nextAgeGroup, nextAgeGroups, nextTags],
      )
      updatedEvents += 1
    }

    // 2. Normalize non-demo user profiles in users table to the 14 canonical themes & 0-1v/1-3v age groups
    const usersRes = await client.query<{
      id: number
      email: string
      family_profile: Record<string, unknown> | null
    }>(
      `SELECT id, email, family_profile
       FROM users
       WHERE family_profile IS NOT NULL`,
    )

    let updatedUsers = 0
    for (const user of usersRes.rows) {
      if (!user.family_profile) continue
      const normalized = normalizeProfile(user.family_profile)
      await client.query(
        `UPDATE users
         SET family_profile = $2::jsonb,
             updated_at = NOW()
         WHERE id = $1`,
        [user.id, JSON.stringify(normalized)],
      )
      updatedUsers += 1
    }

    console.log(
      `✅ Taksonomiamigraatio valmis: ${updatedEvents} tapahtumaa ja ${updatedUsers} käyttäjäprofiilia päivitetty.`,
    )
  } finally {
    await client.end()
  }
}

main().catch((err) => {
  console.error('❌ Taksonomiamigraatio epäonnistui:', err)
  process.exit(1)
})
