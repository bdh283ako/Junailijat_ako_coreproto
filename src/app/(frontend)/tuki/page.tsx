import type { Metadata } from 'next'
import UnifiedSupportConsole from './UnifiedSupportConsole'

export const metadata: Metadata = {
  title: 'Tuki & Ylläpito — Junailijat',
  description:
    'Tukihenkilön yhtenäinen työpöytä: tietosyötteiden hallinta, tapahtumien ja geo-laadun haku, rinnakkaisvertailu vanhaan /api/events- ja EventPulse-syötteeseen, paikkojen varmentaminen, moderointi ja Gemini-vianselvitys.',
}

export default function TukiPage() {
  return <UnifiedSupportConsole />
}
