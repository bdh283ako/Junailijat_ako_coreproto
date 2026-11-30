import { NextRequest } from 'next/server'
import { handlers } from '@/auth'

function withForwardedOrigin(req: NextRequest): NextRequest {
  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
  if (!forwardedHost) return req
  const proto = forwardedProto || req.nextUrl.protocol.replace(/:$/, '')
  const targetOrigin = `${proto}://${forwardedHost}`
  if (req.nextUrl.origin === targetOrigin) return req
  const rewrittenUrl = `${targetOrigin}${req.nextUrl.pathname}${req.nextUrl.search}`
  return new NextRequest(rewrittenUrl, req)
}

export const GET = (req: NextRequest) => handlers.GET(withForwardedOrigin(req))
export const POST = (req: NextRequest) => handlers.POST(withForwardedOrigin(req))
