#!/usr/bin/env node
/**
 * Cross-platform launcher for the isolated Antigravity dev server on port 3001.
 * Overrides DATABASE_URL and POSTGRES_URL to target the local `junailijat_antigravity`
 * database without touching `.env.local` or the original `junailijat` database.
 */

import { spawn } from 'node:child_process'

const DEFAULT_ANTIGRAVITY_DB_URL =
  'postgresql://junailijat:junailijat-local-only@localhost:5432/junailijat_antigravity'

const databaseUrl =
  process.env.ANTIGRAVITY_DATABASE_URL?.trim() || DEFAULT_ANTIGRAVITY_DB_URL
const port = process.env.ANTIGRAVITY_PORT?.trim() || '3001'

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
  NODE_OPTIONS: nodeOptions,
}

console.log(
  `[dev:antigravity] Starting Next.js on http://localhost:${port}/akocoreproto-antigravity (DB: ${safeDbLabel(databaseUrl)})`,
)

const isWindows = process.platform === 'win32'
const command = isWindows ? 'pnpm.cmd' : 'pnpm'
const child = spawn(command, ['exec', 'next', 'dev', '-p', port], {
  stdio: 'inherit',
  env: childEnv,
  shell: isWindows,
})

const forwardSignal = (signal) => {
  if (!child.killed) {
    child.kill(signal)
  }
}

process.on('SIGINT', () => forwardSignal('SIGINT'))
process.on('SIGTERM', () => forwardSignal('SIGTERM'))

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal)
    return
  }
  process.exit(code ?? 0)
})
