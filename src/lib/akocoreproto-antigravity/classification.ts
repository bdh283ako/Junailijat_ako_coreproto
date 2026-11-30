import {
  CANONICAL_AGE_FILTERS,
  CANONICAL_THEME_FILTERS,
} from '@shellproto/eventTaxonomy'
import type { PricingStatus } from './types'

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function pickLocalizedText(field: unknown): string {
  if (!field) return ''
  if (typeof field === 'string') return field.trim()
  if (isRecord(field)) {
    const val = field.fi ?? field.sv ?? field.en ?? Object.values(field)[0]
    return typeof val === 'string' ? val.trim() : ''
  }
  return ''
}

export function stripHtml(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCharCode(Number.parseInt(code, 10)),
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      String.fromCharCode(Number.parseInt(code, 16)),
    )
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

export function classificationValues(value: unknown, depth = 0): string[] {
  if (depth > 4 || value === null || value === undefined) return []
  if (typeof value === 'string') {
    const text = stripHtml(value)
    return text ? [text] : []
  }
  if (typeof value === 'number' && Number.isFinite(value)) return [String(value)]
  if (Array.isArray(value)) {
    return value.flatMap((item) => classificationValues(item, depth + 1))
  }
  if (!isRecord(value)) return []

  return Object.entries(value)
    .filter(([key]) => !/^(?:@context|image|logo|location|position|url|sameas)$/i.test(key))
    .flatMap(([, item]) => classificationValues(item, depth + 1))
}

export function normalizeClassificationText(values: string[]): string {
  return values
    .join(' ')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export function classifyCanonicalAgeLabels(options: {
  ageValues?: unknown[]
  contextText?: string
  minAge?: number | null
  maxAge?: number | null
}): string[] {
  const labels = new Set<string>()
  const addRange = (min: number, max: number) => {
    if (min <= 1 && max >= 0) labels.add(CANONICAL_AGE_FILTERS[0])
    if (min <= 3 && max >= 1 && !(min === 0 && max <= 1)) {
      labels.add(CANONICAL_AGE_FILTERS[1])
    }
    if (min <= 6 && max >= 4) labels.add(CANONICAL_AGE_FILTERS[2])
    if (min <= 12 && max >= 7) labels.add(CANONICAL_AGE_FILTERS[3])
    if (min <= 18 && max >= 13) labels.add(CANONICAL_AGE_FILTERS[4])
    if (min <= 0 && max >= 18) labels.add(CANONICAL_AGE_FILTERS[5])
  }

  if (
    (options.minAge !== undefined && options.minAge !== null) ||
    (options.maxAge !== undefined && options.maxAge !== null)
  ) {
    addRange(options.minAge ?? 0, options.maxAge ?? 18)
  }

  const ageValues = (options.ageValues ?? []).flatMap((value) =>
    classificationValues(value),
  )
  const ageText = normalizeClassificationText(ageValues)
  for (const match of ageText.matchAll(
    /(?:agegroup\/range\s*:\s*)?(\d{1,2})\s*[-–]\s*(\d{1,2})\b/g,
  )) {
    const min = Number(match[1])
    const max = Number(match[2])
    if (min <= max && max <= 99) addRange(min, max)
  }

  const context = normalizeClassificationText([
    ...ageValues,
    options.contextText ?? '',
  ])
  for (const match of context.matchAll(
    /\b(\d{1,2})\s*[-–]\s*(\d{1,2})\s*(?:v(?:uot\w*)?|years?)/g,
  )) {
    const min = Number(match[1])
    const max = Number(match[2])
    if (min <= max && max <= 99) addRange(min, max)
  }
  if (/vauva|baby|infant|agegroup\/baby|p11185/.test(context)) {
    labels.add(CANONICAL_AGE_FILTERS[0])
  }
  if (/taaper|toddler/.test(context)) {
    labels.add(CANONICAL_AGE_FILTERS[1])
  }
  if (/leikki.?ik|preschool/.test(context)) {
    labels.add(CANONICAL_AGE_FILTERS[2])
  }
  if (/kouluik|koulul|school.?age/.test(context)) {
    labels.add(CANONICAL_AGE_FILTERS[3])
  }
  if (/nuori|teini|teenager|adolescent/.test(context)) {
    labels.add(CANONICAL_AGE_FILTERS[4])
  }

  if (labels.size === 0) labels.add(CANONICAL_AGE_FILTERS[5])
  return CANONICAL_AGE_FILTERS.filter((label) => labels.has(label))
}

const CANONICAL_THEME_MATCHERS: Array<{
  label: (typeof CANONICAL_THEME_FILTERS)[number]
  pattern: RegExp
}> = [
  {
    label: CANONICAL_THEME_FILTERS[0],
    pattern: /liikunt|urheil|sport|fitness|exercise|football|jalkapall|uimakoul|jooga|yoga/,
  },
  {
    label: CANONICAL_THEME_FILTERS[1],
    pattern: /ulkoil|puist|luonto|retki|playground|picnic|outdoor|nature|hiking/,
  },
  {
    label: CANONICAL_THEME_FILTERS[2],
    pattern: /kulttuur|esity|teatter|museo|dance|performance|cinema|show/,
  },
  {
    label: CANONICAL_THEME_FILTERS[3],
    pattern: /askartel|tyopaj|kasity|craft|workshop|maala|keramiik|art class/,
  },
  {
    label: CANONICAL_THEME_FILTERS[4],
    pattern: /satu|tarin|kirjast|lukemis|story|stories|library|reading/,
  },
  {
    label: CANONICAL_THEME_FILTERS[5],
    pattern: /musiik|muskari|sing|music|concert|song/,
  },
  {
    label: CANONICAL_THEME_FILTERS[6],
    pattern: /vertaistuk|vanhemm|perhekahvil|parent|peer support|mother|father/,
  },
  {
    label: CANONICAL_THEME_FILTERS[7],
    pattern: /kiertotal|kierrat|kirpp|vaatevaih|arjen apu|ruoka-apu|recycl|reuse|repair|swap|second hand/,
  },
]

export function classifyCanonicalThemeTags(values: unknown[]): string[] {
  const text = normalizeClassificationText(
    values.flatMap((value) => classificationValues(value)),
  )
  return CANONICAL_THEME_MATCHERS
    .filter(({ pattern }) => pattern.test(text))
    .map(({ label }) => label)
}

function pricingNumbers(value: unknown, depth = 0): number[] {
  if (depth > 4 || value === null || value === undefined) return []
  if (typeof value === 'number' && Number.isFinite(value)) return [value]
  if (Array.isArray(value)) {
    return value.flatMap((item) => pricingNumbers(item, depth + 1))
  }
  if (isRecord(value)) {
    return Object.entries(value)
      .filter(([key]) => !/^(?:@context|image|logo|location|position|url|sameas)$/i.test(key))
      .flatMap(([, item]) => pricingNumbers(item, depth + 1))
  }
  return []
}

export function classifyPricing(
  values: unknown[],
  explicitFree?: boolean,
): PricingStatus {
  if (explicitFree === true) return 'free'
  if (explicitFree === false) return 'paid'
  const flattened = values.flatMap((value) => classificationValues(value))
  const text = normalizeClassificationText(flattened)
  if (/maksuton|ilmainen|\bfree\b|no charge/.test(text)) return 'free'
  if (/maksullinen|\bpaid\b|fee|charge|€|\beur\b/.test(text)) return 'paid'

  const numericValues = values.flatMap((value) => pricingNumbers(value))
  if (numericValues.some((value) => value > 0)) return 'paid'
  if (numericValues.length > 0 && numericValues.every((value) => value === 0)) {
    return 'free'
  }
  return 'unknown'
}

export function pricingStatusToIsFree(status: PricingStatus): boolean | null {
  if (status === 'free') return true
  if (status === 'paid') return false
  return null
}

export function defaultPriceText(status: PricingStatus): string | null {
  if (status === 'free') return 'Maksuton'
  if (status === 'paid') return 'Maksullinen'
  return null
}

export function buildCanonicalTags(options: {
  title: string
  description: string
  ageLabels?: string[]
  ageValues?: unknown[]
  classificationData?: unknown[]
  pricingStatus?: PricingStatus
}): string[] {
  const ageLabels =
    options.ageLabels ??
    classifyCanonicalAgeLabels({
      ageValues: options.ageValues,
      contextText: `${options.title} ${options.description}`,
    })
  const classificationData = [
    options.title,
    options.description,
    ...(options.classificationData ?? []),
  ]
  const themeTags = classifyCanonicalThemeTags(classificationData)
  const tags = [...ageLabels, ...themeTags]

  const classificationText = normalizeClassificationText(
    classificationData.flatMap((value) => classificationValues(value)),
  )
  if (
    /hm_kohtaamispaikka|\bplace\b|kohtaamispaik|asukaspuist|perhepuist|perhekahvil|perhekeskus|family center|community center/.test(
      classificationText,
    )
  ) {
    tags.push('hm_kohtaamispaikka')
  }
  if (
    /liikunt|urheil|ulkoil|puist|luonto|retki|uimakoul|pyoraily/.test(
      classificationText,
    )
  ) {
    tags.push('Liikunta & ulkoilu')
  }
  if (
    /kulttuur|esity|teatter|museo|askartel|tyopaj|kirjast|musiik/.test(
      classificationText,
    )
  ) {
    tags.push('Kulttuuri & askartelu')
  }
  if (options.pricingStatus === 'free') tags.push('Maksuton')
  if (options.pricingStatus === 'paid') tags.push('Maksullinen')

  return Array.from(new Set(tags))
}

export function parseTimestampMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    // Distinguish Unix seconds vs milliseconds defensively
    const ms = value > 0 && value < 10_000_000_000 ? value * 1000 : value
    return Number.isFinite(ms) ? ms : null
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const trimmed = value.trim()
    if (/^\d{10,13}$/.test(trimmed)) {
      const num = Number(trimmed)
      return num < 10_000_000_000 ? num * 1000 : num
    }
    const parsed = Date.parse(trimmed)
    return Number.isNaN(parsed) ? null : parsed
  }
  return null
}

export function toIsoTimestamp(value: unknown): string | null {
  const ms = parseTimestampMs(value)
  if (ms === null) return null
  const date = new Date(ms)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}
