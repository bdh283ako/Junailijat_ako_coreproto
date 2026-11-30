import type { EmailAdapter, SendEmailOptions } from 'payload'

const DEFAULT_FROM_NAME = 'PerhePiiri'
const DEFAULT_FROM_ADDRESS = 'no-reply@resend.anakana.fi'

function parseFromHeader(raw: string | undefined): {
  defaultFromName: string
  defaultFromAddress: string
  formatted: string
} {
  const trimmed = raw?.trim()
  if (!trimmed) {
    return {
      defaultFromName: DEFAULT_FROM_NAME,
      defaultFromAddress: DEFAULT_FROM_ADDRESS,
      formatted: `${DEFAULT_FROM_NAME} <${DEFAULT_FROM_ADDRESS}>`,
    }
  }
  const match = trimmed.match(/^(.*?)\s*<([^<>@\s]+@[^<>@\s]+)>$/)
  if (match) {
    const name = match[1].trim().replace(/^["']|["']$/g, '') || DEFAULT_FROM_NAME
    const address = match[2].trim()
    return {
      defaultFromName: name,
      defaultFromAddress: address,
      formatted: `${name} <${address}>`,
    }
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return {
      defaultFromName: DEFAULT_FROM_NAME,
      defaultFromAddress: trimmed,
      formatted: `${DEFAULT_FROM_NAME} <${trimmed}>`,
    }
  }
  return {
    defaultFromName: DEFAULT_FROM_NAME,
    defaultFromAddress: DEFAULT_FROM_ADDRESS,
    formatted: `${DEFAULT_FROM_NAME} <${DEFAULT_FROM_ADDRESS}>`,
  }
}

function normalizeAddresses(
  value: SendEmailOptions['to'] | SendEmailOptions['cc'] | SendEmailOptions['bcc'],
): string[] {
  if (!value) return []
  const items = Array.isArray(value) ? value : [value]
  const out: string[] = []
  for (const item of items) {
    if (typeof item === 'string') {
      const trimmed = item.trim()
      if (trimmed) out.push(trimmed)
    } else if (item && typeof item === 'object' && 'address' in item && item.address) {
      const address = String(item.address).trim()
      const name = 'name' in item && item.name ? String(item.name).trim() : ''
      if (address) out.push(name ? `${name} <${address}>` : address)
    }
  }
  return out
}

function formatFromOption(
  from: SendEmailOptions['from'],
  fallbackFormatted: string,
): string {
  if (!from) return fallbackFormatted
  if (typeof from === 'string') return from.trim() || fallbackFormatted
  if (typeof from === 'object' && 'address' in from && from.address) {
    const address = String(from.address).trim()
    const name = 'name' in from && from.name ? String(from.name).trim() : ''
    return name ? `${name} <${address}>` : address
  }
  return fallbackFormatted
}

/**
 * Zero-dependency Resend HTTP API EmailAdapter for Payload CMS 4 on Vercel.
 * - Uses `RESEND_API_KEY` + `AG_EMAIL_FROM` (defaults to `PerhePiiri <no-reply@resend.anakana.fi>`).
 * - Falls back safely to structured logging when `RESEND_API_KEY` is not yet configured,
 *   silencing Payload's "No email adapter provided" warning during builds and local dev.
 */
export function createPayloadResendEmailAdapter(): EmailAdapter {
  const fromInfo = parseFromHeader(process.env.AG_EMAIL_FROM)

  return ({ payload }) => ({
    name: 'resend-http',
    defaultFromAddress: fromInfo.defaultFromAddress,
    defaultFromName: fromInfo.defaultFromName,
    sendEmail: async (message: SendEmailOptions) => {
      const to = normalizeAddresses(message.to)
      if (to.length === 0) {
        payload.logger.warn('Payload Resend adapter: skipping email with empty recipient list.')
        return null
      }

      const apiKey = process.env.RESEND_API_KEY?.trim()
      const from = formatFromOption(message.from, fromInfo.formatted)
      const subject = typeof message.subject === 'string' ? message.subject : '(no subject)'

      if (!apiKey) {
        payload.logger.info(
          `[email:log-only] RESEND_API_KEY not set — skipped Payload email "${subject}" from ${from} (${to.length} recipient(s)).`,
        )
        return { mode: 'log-only', id: null }
      }

      const cc = normalizeAddresses(message.cc)
      const bcc = normalizeAddresses(message.bcc)
      const replyToList = normalizeAddresses(message.replyTo)
      const envReplyTo = process.env.AG_EMAIL_REPLY_TO?.trim()
      const replyTo = replyToList.length > 0 ? replyToList : envReplyTo ? [envReplyTo] : undefined

      const html = typeof message.html === 'string' ? message.html : undefined
      const text =
        typeof message.text === 'string'
          ? message.text
          : html
            ? undefined
            : subject

      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 15_000)

      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from,
            to,
            subject,
            ...(html ? { html } : {}),
            ...(text ? { text } : {}),
            ...(cc.length > 0 ? { cc } : {}),
            ...(bcc.length > 0 ? { bcc } : {}),
            ...(replyTo ? { reply_to: replyTo } : {}),
          }),
          signal: controller.signal,
        })

        const data = (await response.json().catch(() => ({}))) as {
          id?: string
          message?: string
        }

        if (!response.ok) {
          throw new Error(data.message || `Resend API error (HTTP ${response.status})`)
        }

        return data
      } finally {
        clearTimeout(timeout)
      }
    },
  })
}
