import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'
import { createDomainRedirects, DOMAIN_REDIRECT_MAPPINGS } from './src/lib/domain-redirects'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

const nextConfig: NextConfig = {
  distDir: process.env.NODE_ENV === 'development' ? '.next-dev' : '.next',
  turbopack: {
    root: path.resolve(dirname),
  },
  enablePrerenderSourceMaps: false,
  experimental: {
    agentUpgrade: 'security',
    cpus: 2,
  },
  env: {
    NEXT_PUBLIC_SITE_URL:
      process.env.NEXT_PUBLIC_SITE_URL ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000'),
  },
  async redirects() {
    return [
      ...createDomainRedirects(DOMAIN_REDIRECT_MAPPINGS),
      {
        source: '/akotestaa/shellproto',
        destination: '/',
        permanent: true,
      },
    ]
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
