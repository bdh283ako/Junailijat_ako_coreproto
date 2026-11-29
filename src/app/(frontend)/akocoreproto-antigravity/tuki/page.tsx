import type { Metadata } from 'next'
import AdminConsoleView from './AdminConsoleView'

export const metadata: Metadata = {
  title: 'Ylläpitokonsoli — Tapahtumat & Kohtaamispaikat',
  description:
    'Tukihenkilön ylläpitokonsoli syötteiden hallintaan, paikkojen varmentamiseen, tapahtumien moderointiin, Seurakunnat vs. EventPulse -vertailuun ja Gemini-vianselvitykseen.',
}

export default function AkocoreprotoAntigravityAdminPage() {
  return <AdminConsoleView />
}
