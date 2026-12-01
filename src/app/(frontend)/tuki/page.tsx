import type { Metadata } from 'next'
import { checkTukiAccess } from '@/lib/akocoreproto-antigravity/tuki-auth'
import TukiAccessGate from './TukiAccessGate'
import UnifiedSupportConsole from './UnifiedSupportConsole'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Tuki & Ylläpito — hoodeilla.fi',
  description:
    'Tukihenkilön yhtenäinen työpöytä: tietosyötteiden hallinta, tapahtumien ja geo-laadun haku, rinnakkaisvertailu vanhaan /api/events- ja EventPulse-syötteeseen, paikkojen varmentaminen, moderointi ja Gemini-vianselvitys.',
}

export default async function TukiPage() {
  const access = await checkTukiAccess()
  if (!access.allowed) {
    return (
      <TukiAccessGate
        reason={access.reason}
        email={access.email}
        callbackUrl="/tuki"
      />
    )
  }

  return <UnifiedSupportConsole initialActor={access.actor} />
}
