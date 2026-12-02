import { domainToASCII } from 'node:url'

export interface DomainRedirectMapping {
  sourceHosts: readonly string[]
  destinationHost: string
}

export const DOMAIN_REDIRECT_MAPPINGS: readonly DomainRedirectMapping[] = [
  {
    sourceHosts: ['hoodeilla.fi', 'www.hoodeilla.fi'],
    destinationHost: 'perhepiiri.hoodeilla.fi',
  },
  {
    sourceHosts: ['junailijat-ako-coreproto-ag.vercel.app'],
    destinationHost: 'perhepiiri.hoodeilla.fi',
  },
]

function normalizeHostname(hostname: string): string {
  const normalized = domainToASCII(hostname.trim().replace(/\.$/, '').toLowerCase())
  if (!normalized) {
    throw new Error(`Invalid redirect hostname: ${hostname}`)
  }
  return normalized
}

export function createDomainRedirects(mappings: readonly DomainRedirectMapping[]) {
  const destinations = new Map<string, string>()

  for (const { sourceHosts, destinationHost } of mappings) {
    const destination = normalizeHostname(destinationHost)

    for (const sourceHost of sourceHosts) {
      const source = normalizeHostname(sourceHost)
      const existingDestination = destinations.get(source)

      if (source === destination) {
        throw new Error(`Domain redirect cannot target itself: ${source}`)
      }
      if (existingDestination && existingDestination !== destination) {
        throw new Error(`Conflicting redirect destinations for hostname: ${source}`)
      }

      destinations.set(source, destination)
    }
  }

  return [...destinations].map(([source, destination]) => ({
    source: '/:path*',
    destination: `https://${destination}/:path*`,
    permanent: true as const,
    has: [{ type: 'host' as const, value: source }],
  }))
}
