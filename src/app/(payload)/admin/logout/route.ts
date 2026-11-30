import { redirect } from 'next/navigation'
import type { NextRequest } from 'next/server'

export function GET(request: NextRequest) {
  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  const isLocalhost =
    !configuredSiteUrl ||
    configuredSiteUrl.includes('localhost') ||
    configuredSiteUrl.includes('127.0.0.1')
  const origin = isLocalhost ? request.nextUrl.origin : configuredSiteUrl
  const logoutRedirect = new URL('/', origin).toString()
  redirect(`/api/admins/logout?redirect=${encodeURIComponent(logoutRedirect)}`)
}
