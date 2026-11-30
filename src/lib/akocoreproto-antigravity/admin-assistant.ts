import 'server-only'

import { GoogleGenAI } from '@google/genai'
import {
  DEFAULT_GEMINI_CLASSIFIER_MODEL,
  FALLBACK_GEMINI_CLASSIFIER_MODEL,
} from './classifier-genai'
import type {
  AdminVenueRecord,
  FeedConfigRecord,
  SystemHealthSnapshot,
} from './db/adminRepository'
import type { FeedSyncRunSummary } from './db/repository'

export interface AdminDiagnoseContext {
  question: string
  health: SystemHealthSnapshot
  configs: FeedConfigRecord[]
  recentRuns: FeedSyncRunSummary[]
  venuesNeedingReview: AdminVenueRecord[]
}

export interface AdminDiagnoseResult {
  answer: string
  method: 'genai' | 'deterministic-fallback'
  model: string
  generatedAt: string
  fallbackReason?: string
}

const ADMIN_ASSISTANT_SYSTEM_PROMPT = `Olet Junailijat-perhesovelluksen tapahtuma- ja kohtaamispaikkahaun tekninen tukiapuri.
Käyttäjä on palvelua ylläpitävä tukihenkilö, joka EI välttämättä koodaa — hän käyttää tätä Ylläpitokonsolia selaimessa.

Säännöt vastaukselle:
1. Vastaa selkeällä, rauhallisella ja käytännönläheisellä suomen kielellä (Markdown: lyhyt tilannekuva + numeroitu toimintasuunnitelma).
2. Kerro ensin, mitä tukihenkilö voi tehdä HETI itse Ylläpitokonsolissa (esim. muuttaa aikakatkaisua tai estosanoja Syötteet & asetukset -välilehdellä, korjata ja varmentaa paikan koordinaatit Paikat & moderointi -välilehdellä, vaihtaa tapahtuman kategorian tai piilottaa virheellisen rivin, tai ajaa manuaalisen synkronoinnin).
3. Kerro erikseen kohdassa "Milloin eskaloida kehittäjälle", jos ongelma vaatii koodimuutosta (esim. ulkoisen rajapinnan rakennemuutos tai Cloudflare-esto).
4. ÄLÄ KOSKAAN arvaa tai keksi puuttuvia katuosoitteita tai koordinaatteja — ohjaa tukihenkilö tarkistamaan virallinen osoite ja tallentamaan se käsin Paikat & moderointi -välilehdelle.
5. Perusta vastauksesi vain mukana annettuun reaaliaikaiseen tilannekuvaan.`

function buildDeterministicFallbackAnswer(ctx: AdminDiagnoseContext): string {
  const lines: string[] = [
    '### Automaattinen vianmääritys (sääntöpohjainen varatila)',
    '',
    `Kysymyksesi: *"${ctx.question}"*`,
    '',
    '#### Nykytila',
    `- **Aktiivisia tapahtumia yhteensä:** ${ctx.health.activeEventsTotal} (Linked Events: ${ctx.health.countsBySource['linked-events']}, Lähellä.fi: ${ctx.health.countsBySource.lahella}, Seurakunnat: ${ctx.health.countsBySource.seurakunnat})`,
    `- **Kategoriat:** Perhe & harrastus ${ctx.health.countsByCategory['perhe-ja-harrastus']} kpl, Tuki & mielenterveys ${ctx.health.countsByCategory['tuki-ja-mielenterveys']} kpl`,
    `- **Paikkojen geo-laatu:** ${ctx.health.venueGeoCounts.exact} tarkkaa, ${ctx.health.venueGeoCounts.municipalityFallback} kuntakeskipiste-fallbackia, ${ctx.health.venueGeoCounts.unverified} vahvistamatonta (${ctx.health.venueGeoCounts.verifiedManually} käsin varmennettua).`,
    '',
    '#### Suositellut toimenpiteet Ylläpitokonsolissa',
  ]

  if (ctx.health.recentErrors.length > 0) {
    const latest = ctx.health.recentErrors[0]
    lines.push(
      `1. **Tarkista viimeisin synkronointivirhe (${latest.source}):** \`${latest.error}\`. Kokeile nostaa lähteen *Aikakatkaisu (ms)* -arvoa **Syötteet & asetukset** -välilehdellä ja aja synkronointi uudelleen.`,
    )
  } else {
    lines.push(
      '1. **Synkronoinnit ovat terveitä:** Viimeisimmissä ajoissa ei ole kriittisiä virheitä. Voit säätää sivukokoa, aikakatkaisua tai lisätä omia estosanoja **Syötteet & asetukset** -välilehdellä.',
    )
  }

  if (ctx.venuesNeedingReview.length > 0) {
    const names = ctx.venuesNeedingReview
      .slice(0, 3)
      .map((v) => `**${v.name}** (${v.geoConfidence})`)
      .join(', ')
    lines.push(
      `2. **Varmenna puutteelliset paikat käsin:** Esim. ${names}. Avaa **Paikat & moderointi** -välilehti, tarkista virallinen katuosoite ja koordinaatit, ja tallenna — sen jälkeen synkronoinnit eivät ylikirjoita niitä.`,
    )
  }

  lines.push(
    '3. **Sisällön moderointi:** Jos listauksessa näkyy väärään kategoriaan osunut tai sopimaton ilmoitus, vaihda sen kategoria tai piilota se **Paikat & moderointi** -välilehdellä tai lisää estettävä termi lähteen *Omat estosanat* -kenttään.',
  )

  return lines.join('\n')
}

function isModelNotFound(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err)
  return /NOT_FOUND|404/.test(raw) && /model/i.test(raw)
}

export async function runAdminTroubleshootingAssistant(
  ctx: AdminDiagnoseContext,
): Promise<AdminDiagnoseResult> {
  const generatedAt = new Date().toISOString()
  const apiKey =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    ''
  const preferredModel =
    process.env.GEMINI_ADMIN_MODEL?.trim() ||
    process.env.GEMINI_CLASSIFIER_MODEL?.trim() ||
    DEFAULT_GEMINI_CLASSIFIER_MODEL

  if (!apiKey) {
    return {
      answer: buildDeterministicFallbackAnswer(ctx),
      method: 'deterministic-fallback',
      model: preferredModel,
      generatedAt,
      fallbackReason: 'GEMINI_API_KEY / GOOGLE_API_KEY ei ole asetettu',
    }
  }

  // Build strictly sanitized telemetry payload (never includes secrets or user PII)
  const sanitizedSnapshot = {
    activeEventsTotal: ctx.health.activeEventsTotal,
    hiddenOrExpiredEventsTotal: ctx.health.hiddenOrExpiredEventsTotal,
    countsBySource: ctx.health.countsBySource,
    countsByCategory: ctx.health.countsByCategory,
    venueGeoCounts: ctx.health.venueGeoCounts,
    alerts: ctx.health.alerts,
    feedConfigs: ctx.configs.map((c) => ({
      source: c.source,
      enabled: c.enabled,
      timeoutMs: c.timeoutMs,
      pageSize: c.pageSize,
      maxPages: c.maxPages,
      physicalPlacesOnly: c.physicalPlacesOnly,
      includeGeneralFallback: c.includeGeneralFallback,
      genaiEnabled: c.genaiEnabled,
      extraExcludeKeywords: c.extraExcludeKeywords,
    })),
    recentSyncRuns: ctx.recentRuns.slice(0, 10).map((r) => ({
      source: r.source,
      status: r.status,
      rawCount: r.rawCount,
      filteredCount: r.filteredCount,
      upsertedCount: r.upsertedCount,
      expiredCount: r.expiredCount,
      durationMs: r.durationMs,
      fetchedAt: r.fetchedAt,
      error: r.error ?? null,
    })),
    sampleVenuesNeedingReview: ctx.venuesNeedingReview.slice(0, 10).map((v) => ({
      name: v.name,
      municipality: v.municipality,
      streetAddress: v.streetAddress,
      geoConfidence: v.geoConfidence,
      activeEventCount: v.activeEventCount,
      verifiedManually: v.verifiedManually,
    })),
  }

  const userPrompt = `Tukihenkilön kysymys:\n${ctx.question.trim()}\n\nJärjestelmän reaaliaikainen tilannekuva (JSON):\n${JSON.stringify(sanitizedSnapshot, null, 2)}`

  const client = new GoogleGenAI({ apiKey })
  let activeModel = preferredModel

  const callGemini = async (model: string) => {
    const response = await client.models.generateContent({
      model,
      contents: userPrompt,
      config: {
        systemInstruction: ADMIN_ASSISTANT_SYSTEM_PROMPT,
        temperature: 0.2,
      },
    })
    const text = response.text?.trim() ?? ''
    if (!text) throw new Error('Gemini palautti tyhjän vastauksen.')
    return text
  }

  try {
    let answer: string
    try {
      answer = await callGemini(activeModel)
    } catch (firstErr) {
      if (
        isModelNotFound(firstErr) &&
        activeModel !== FALLBACK_GEMINI_CLASSIFIER_MODEL
      ) {
        activeModel = FALLBACK_GEMINI_CLASSIFIER_MODEL
        answer = await callGemini(activeModel)
      } else {
        throw firstErr
      }
    }

    return {
      answer,
      method: 'genai',
      model: activeModel,
      generatedAt,
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message.slice(0, 120) : 'GENAI_ERROR'
    return {
      answer: buildDeterministicFallbackAnswer(ctx),
      method: 'deterministic-fallback',
      model: activeModel,
      generatedAt,
      fallbackReason: reason,
    }
  }
}
