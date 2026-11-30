#!/usr/bin/env node
/**
 * Cross-platform launcher for the isolated Antigravity dev server on port 3001.
 * Overrides DATABASE_URL and POSTGRES_URL to target the local `junailijat_antigravity`
 * database without touching `.env.local` or the original `junailijat` database.
 *
 * When local `certificates/localhost-key.pem` and `certificates/localhost.pem` exist
 * (and `--http-only` is not passed), binds a lightweight dual HTTP + HTTPS multiplexer
 * on port 3001 forwarding to an internal Next.js dev server so BOTH
 * `http://localhost:3001` and `https://localhost:3001` work simultaneously.
 */

import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import path from 'node:path'

const DEFAULT_ANTIGRAVITY_DB_URL =
  'postgresql://junailijat:junailijat-local-only@localhost:5432/junailijat_antigravity'

const databaseUrl =
  process.env.ANTIGRAVITY_DATABASE_URL?.trim() || DEFAULT_ANTIGRAVITY_DB_URL
const port = Number(process.env.ANTIGRAVITY_PORT?.trim() || '3001')
const internalPort = Number(process.env.ANTIGRAVITY_INTERNAL_PORT?.trim() || String(port + 100))
const httpOnly = process.argv.includes('--http-only')
const forceHttps =
  process.argv.includes('--https') ||
  process.env.ANTIGRAVITY_HTTPS === '1' ||
  process.env.ANTIGRAVITY_HTTPS === 'true'

const keyPath = path.resolve(process.cwd(), 'certificates', 'localhost-key.pem')
const certPath = path.resolve(process.cwd(), 'certificates', 'localhost.pem')
const hasLocalCert = existsSync(keyPath) && existsSync(certPath)
const useDualProxy = !httpOnly && hasLocalCert

function safeDbLabel(connectionString) {
  try {
    const parsed = new URL(connectionString)
    return `${parsed.hostname}:${parsed.port || '5432'}${parsed.pathname}`
  } catch {
    return 'junailijat_antigravity'
  }
}

const existingNodeOptions = process.env.NODE_OPTIONS?.trim() || ''
const nodeOptions = existingNodeOptions.includes('--no-deprecation')
  ? existingNodeOptions
  : [existingNodeOptions, '--no-deprecation'].filter(Boolean).join(' ')

const childEnv = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  POSTGRES_URL: databaseUrl,
  AUTH_COOKIE_SUFFIX: process.env.AUTH_COOKIE_SUFFIX?.trim() || `ag${port}`,
  NODE_OPTIONS: nodeOptions,
}

const isWindows = process.platform === 'win32'
const command = isWindows ? 'pnpm.cmd' : 'pnpm'

function startDualProtocolProxy(publicPort, upstreamPort) {
  const key = readFileSync(keyPath)
  const cert = readFileSync(certPath)

  const handleHttpRequest = (proto) => (req, res) => {
    const hostHeader = req.headers.host || `localhost:${publicPort}`
    const headers = {
      ...req.headers,
      host: hostHeader,
      'x-forwarded-host': hostHeader,
      'x-forwarded-proto': proto,
      'x-forwarded-port': String(publicPort),
    }

    const proxyReq = http.request(
      {
        hostname: '127.0.0.1',
        port: upstreamPort,
        method: req.method,
        path: req.url,
        headers,
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode || 502, proxyRes.headers)
        proxyRes.pipe(res)
      },
    )

    proxyReq.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' })
      }
      res.end('Antigravity dev server is still starting up — reload in a moment.')
    })

    req.pipe(proxyReq)
  }

  const handleUpgrade = (proto) => (req, socket, head) => {
    const upstream = net.connect(upstreamPort, '127.0.0.1', () => {
      const hostHeader = req.headers.host || `localhost:${publicPort}`
      const rawHeaders = Object.entries(req.headers)
        .filter(([k]) => !k.toLowerCase().startsWith('x-forwarded-'))
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
      rawHeaders.push(`x-forwarded-host: ${hostHeader}`)
      rawHeaders.push(`x-forwarded-proto: ${proto}`)
      rawHeaders.push(`x-forwarded-port: ${publicPort}`)
      upstream.write(
        `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n${rawHeaders.join('\r\n')}\r\n\r\n`,
      )
      if (head && head.length > 0) upstream.write(head)
      socket.pipe(upstream)
      upstream.pipe(socket)
    })

    const cleanup = () => {
      if (!socket.destroyed) socket.destroy()
      if (!upstream.destroyed) upstream.destroy()
    }
    upstream.on('error', cleanup)
    socket.on('error', cleanup)
  }

  const httpServer = http.createServer(handleHttpRequest('http'))
  const httpsServer = https.createServer({ key, cert }, handleHttpRequest('https'))
  httpServer.on('upgrade', handleUpgrade('http'))
  httpsServer.on('upgrade', handleUpgrade('https'))

  const mux = net.createServer((socket) => {
    socket.once('readable', () => {
      const chunk = socket.read(1)
      if (!chunk) return
      const firstByte = chunk[0]
      socket.unshift(chunk)
      // 0x16 = TLS handshake record (ClientHello)
      if (firstByte === 0x16) {
        httpsServer.emit('connection', socket)
      } else {
        httpServer.emit('connection', socket)
      }
    })
    socket.on('error', () => {
      if (!socket.destroyed) socket.destroy()
    })
  })

  mux.listen(publicPort, () => {
    console.log(
      `[dev:antigravity] Dual proxy listening on http://localhost:${publicPort} AND https://localhost:${publicPort} -> internal :${upstreamPort}`,
    )
  })

  return () => {
    mux.close()
    httpServer.close()
    httpsServer.close()
  }
}

let closeProxy = null
let nextArgs

if (useDualProxy) {
  console.log(
    `[dev:antigravity] Starting Next.js (HTTP + HTTPS) on http://localhost:${port} & https://localhost:${port} (DB: ${safeDbLabel(databaseUrl)})`,
  )
  closeProxy = startDualProtocolProxy(port, internalPort)
  nextArgs = ['exec', 'next', 'dev', '-H', '127.0.0.1', '-p', String(internalPort)]
} else {
  const protocol = forceHttps ? 'https' : 'http'
  console.log(
    `[dev:antigravity] Starting Next.js on ${protocol}://localhost:${port}/akocoreproto-antigravity (DB: ${safeDbLabel(databaseUrl)})`,
  )
  nextArgs = ['exec', 'next', 'dev', '-p', String(port)]
  if (forceHttps) {
    nextArgs.push('--experimental-https')
  }
}

const child = spawn(command, nextArgs, {
  stdio: 'inherit',
  env: childEnv,
  shell: isWindows,
})

const forwardSignal = (signal) => {
  closeProxy?.()
  if (!child.killed) {
    child.kill(signal)
  }
}

process.on('SIGINT', () => forwardSignal('SIGINT'))
process.on('SIGTERM', () => forwardSignal('SIGTERM'))

child.on('exit', (code, signal) => {
  closeProxy?.()
  if (signal) {
    process.kill(process.pid, signal)
    return
  }
  process.exit(code ?? 0)
})
