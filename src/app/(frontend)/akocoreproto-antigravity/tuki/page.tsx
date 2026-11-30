import type { Metadata } from 'next'
import { checkTukiAccess } from '@/lib/akocoreproto-antigravity/tuki-auth'
import TukiAccessGate from '../../tuki/TukiAccessGate'
import AdminConsoleView from './AdminConsoleView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Ylläpitokonsoli — Tapahtumat & Kohtaamispaikat',
  description:
    'Tukihenkilön ylläpitokonsoli syötteiden hallintaan, paikkojen varmentamiseen, tapahtumien moderointiin, Seurakunnat vs. EventPulse -vertailuun ja Gemini-vianselvitykseen.',
}

export default async function AkocoreprotoAntigravityAdminPage() {
  const access = await checkTukiAccess()
  if (!access.allowed) {
    return (
      <TukiAccessGate
        reason={access.reason}
        email={access.email}
        callbackUrl="/akocoreproto-antigravity/tuki"
      />
    )
  }

  return <AdminConsoleView />
}
