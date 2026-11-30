export const CANONICAL_AGE_FILTERS = [
  'Vauvat (0–1v)',
  'Taaperot (1–3v)',
  'Leikki-ikäiset (4–6v)',
  'Kouluikäiset (7–12v)',
  'Nuoret & teinit (13–18v)',
  'Kaikenikäisille / Perheet',
] as const

export const CANONICAL_THEME_FILTERS = [
  'Liikunta & palloilu',
  'Uinti & vesiliikunta',
  'Ulkoilu & leikkipuistot',
  'Luonto, retket & eläimet',
  'Musiikki & muskari',
  'Kirjasto, sadut & lukeminen',
  'Teatteri, sirkus & esitykset',
  'Museot & kulttuuri',
  'Kuvataide, askartelu & kädentaidot',
  'Pelit, lautapelit & leikki',
  'Tiede, koodaus & digitaidot',
  'Ruoanlaitto & leivonta',
  'Perhekahvilat & vertaistuki',
  'Kiertotalous & arjen apu',
] as const

export const CANONICAL_EVENT_FILTERS = [
  ...CANONICAL_AGE_FILTERS,
  ...CANONICAL_THEME_FILTERS,
] as const

export type CanonicalEventFilter = (typeof CANONICAL_EVENT_FILTERS)[number]
