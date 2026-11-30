import type { Metadata } from 'next'
import AntigravityComparisonView from './AntigravityComparisonView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Akocoreproto Antigravity — Tapahtumakerros & vertailu',
  description:
    'Rinnakkainen PostgreSQL-pohjainen tapahtumatietokerros, deterministinen geo-laadun tarkastus ja vertailu vanhaan /api/events-syötteeseen.',
}

export default function AkocoreprotoAntigravityPage() {
  return <AntigravityComparisonView />
}
