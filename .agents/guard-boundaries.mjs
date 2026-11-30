#!/usr/bin/env node
/**
 * Antigravity PreToolUse hard write-boundary guard for `feat/akocoreproto-antigravity`.
 *
 * Blocks file creation/editing in Cline / Payload CMS core / secret paths while
 * allowing read-only imports (e.g. `@shellproto/pksAreas`, `mapGeoResolver`, `eventTaxonomy`).
 */

import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const PROJECT_ROOT = path.resolve(__dirname, '..')

const PROTECTED_PREFIXES = [
  'src/app/(frontend)/akotestaa/shellproto',
  'src/collections',
  'src/migrations',
  '.clinerules',
]

const PROTECTED_EXACT_FILES = [
  'src/app/(frontend)/api/events/route.ts',
  'src/payload.config.ts',
  '.clineignore',
  'security.md',
  'license',
  'contributors.md',
]

function normalizeRelPath(rawTargetPath) {
  const resolved = path.isAbsolute(rawTargetPath)
    ? path.resolve(rawTargetPath)
    : path.resolve(PROJECT_ROOT, rawTargetPath)
  const rel = path.relative(PROJECT_ROOT, resolved).replace(/\\/g, '/')
  return rel
}

function findViolation(relPath) {
  const lower = relPath.toLowerCase()

  for (const prefix of PROTECTED_PREFIXES) {
    if (lower === prefix || lower.startsWith(`${prefix}/`)) {
      return `Off-limits directory '${prefix}/' is protected from Antigravity writes.`
    }
  }

  for (const exact of PROTECTED_EXACT_FILES) {
    if (lower === exact) {
      return `Off-limits file '${exact}' is protected from Antigravity writes.`
    }
  }

  const baseName = path.posix.basename(lower)
  if ((baseName === '.env' || baseName.startsWith('.env.')) && baseName !== '.env.example') {
    return `Protected environment file '${relPath}' cannot be modified by Antigravity.`
  }

  return null
}

function extractTargetPath(args) {
  if (!args || typeof args !== 'object') return null
  for (const key of ['Path', 'TargetFile', 'path', 'filePath', 'target_file']) {
    if (typeof args[key] === 'string' && args[key].trim() !== '') {
      return args[key].trim()
    }
  }
  return null
}

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) {
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8').trim()
}

function respond(payload) {
  process.stdout.write(`${JSON.stringify(payload)}\n`)
}

async function main() {
  const rawInput = await readStdin()
  if (!rawInput) {
    respond({
      decision: 'ask',
      reason: 'Boundary guard received empty PreToolUse payload.',
    })
    return
  }

  let event
  try {
    event = JSON.parse(rawInput)
  } catch {
    respond({
      decision: 'ask',
      reason: 'Boundary guard could not parse PreToolUse JSON payload.',
    })
    return
  }

  const targetPath = extractTargetPath(event?.toolCall?.args)
  if (!targetPath) {
    respond({ decision: 'allow' })
    return
  }

  const relPath = normalizeRelPath(targetPath)
  const violation = findViolation(relPath)
  if (violation) {
    respond({
      decision: 'deny',
      reason: `Blocked by .agents/guard-boundaries.mjs: ${violation} (target: ${relPath})`,
    })
    return
  }

  respond({ decision: 'allow' })
}

main().catch((err) => {
  respond({
    decision: 'ask',
    reason: `Boundary guard error: ${err instanceof Error ? err.message : String(err)}`,
  })
})
