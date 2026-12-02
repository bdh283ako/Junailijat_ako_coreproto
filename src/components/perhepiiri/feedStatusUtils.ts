import type { FeedSourcesMeta } from './DebugMonitorPanels'
import type { EventFeedStatus } from './useEventsFeed'

export function getSourceStatusBadge(status: EventFeedStatus, sources: FeedSourcesMeta | null) {
  if (status === 'loading') {
    return {
      label: 'Ladataan tapahtumalähteitä...',
      className: 'bg-slate-100 text-slate-700 border-slate-200',
      dotClass: 'bg-slate-400 animate-pulse',
    }
  }

  if (status === 'fallback' || !sources) {
    return {
      label: 'Tapahtumasyöte ei vastaa (0 tapahtumaa)',
      className: 'bg-rose-50 text-rose-700 border-rose-200',
      dotClass: 'bg-rose-500',
    }
  }

  const seurakunnatCount = sources.seurakunnatCount ?? 0
  const isAgProvider = sources.provider === 'akocoreproto-antigravity'

  const activeSourceCount = [
    isAgProvider ? seurakunnatCount > 0 : sources.karoCount > 0,
    sources.lahellaCount > 0,
    sources.linkedEventsCount > 0,
  ].filter(Boolean).length

  const summaryParts = [
    `Linked Events (${sources.linkedEventsCount})`,
    `Lähellä.fi (${sources.lahellaCount})`,
    isAgProvider ? `Seurakunnat (${seurakunnatCount})` : `EventPulse (${sources.karoCount})`,
  ]

  if (activeSourceCount >= 2) {
    return {
      label: `Live-lähteet aktiivisia: ${summaryParts.join(' • ')}`,
      className:
        'bg-[var(--color-amber)]/10 text-[var(--color-ink)] border-[var(--color-amber)]/40',
      dotClass: 'bg-[var(--color-amber)]',
    }
  }

  if (activeSourceCount === 1) {
    return {
      label: `Osittainen syöte (1/3): ${summaryParts.join(' • ')}`,
      className:
        'bg-[var(--color-amber)]/10 text-[var(--color-ink)] border-[var(--color-amber)]/40',
      dotClass: 'bg-[var(--color-amber)]',
    }
  }

  return {
    label: 'Demo-varadata (0 tapahtumaa lähteistä)',
    className: 'bg-[var(--color-amber)]/10 text-[var(--color-ink)] border-[var(--color-amber)]/40',
    dotClass: 'bg-[var(--color-amber)]',
  }
}
