import assert from 'node:assert/strict'
import test from 'node:test'
import { createDomainRedirects, type DomainRedirectMapping } from '../src/lib/domain-redirects'

test('creates permanent host redirects to the final canonical host', () => {
  const redirects = createDomainRedirects([
    {
      sourceHosts: ['hoodeilla.fi', 'www.hoodeilla.fi', 'junailijat-ako-coreproto-ag.vercel.app'],
      destinationHost: 'perhepiiri.hoodeilla.fi',
    },
  ])

  assert.equal(redirects.length, 3)
  assert.deepEqual(redirects[0], {
    source: '/:path*',
    destination: 'https://perhepiiri.hoodeilla.fi/:path*',
    permanent: true,
    has: [{ type: 'host', value: 'hoodeilla.fi' }],
  })
  assert.equal(redirects[2].has[0].value, 'junailijat-ako-coreproto-ag.vercel.app')
})

test('normalizes Unicode and punycode domain names to the same host', () => {
  const redirects = createDomainRedirects([
    {
      sourceHosts: ['kylillä.fi', 'xn--kylill-gua.fi'],
      destinationHost: 'perhepiiri.hoodeilla.fi',
    },
  ])

  assert.equal(redirects.length, 1)
  assert.equal(redirects[0].has[0].value, 'xn--kylill-gua.fi')
})

test('rejects self-redirects and conflicting destinations', () => {
  assert.throws(
    () =>
      createDomainRedirects([{ sourceHosts: ['hoodeilla.fi'], destinationHost: 'hoodeilla.fi' }]),
    /cannot target itself/,
  )

  const conflictingMappings: DomainRedirectMapping[] = [
    { sourceHosts: ['hoodeilla.fi'], destinationHost: 'perhepiiri.hoodeilla.fi' },
    { sourceHosts: ['HOODEILLA.FI.'], destinationHost: 'another.hoodeilla.fi' },
  ]

  assert.throws(
    () => createDomainRedirects(conflictingMappings),
    /Conflicting redirect destinations/,
  )
})
