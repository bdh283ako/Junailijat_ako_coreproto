import 'server-only'

import { getSharedPostgresPool } from './db/pool'

export const DEFAULT_AG_EMAIL_DOMAIN = 'resend.anakana.fi'
export const DEFAULT_AG_EMAIL_FROM = `PerhePiiri <no-reply@${DEFAULT_AG_EMAIL_DOMAIN}>`
export const AG_EMAIL_DAILY_LIMIT = 10

export interface EmailConfigStatus {
  configured: boolean
  provider: 'resend' | 'log-only'
  from: string
  replyTo: string | null
  domain: string
}

export interface SendEmailResult {
  delivered: boolean
  mode: 'resend' | 'log-only'
  from: string
  messageId: string | null
  remaining24h: number
  limit24h: number
}

declare global {
  var __agEmailLogTableReady: boolean | undefined
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function isValidEmailAddress(value: string): boolean {
  const trimmed = value.trim()
  return trimmed.length >= 5 && trimmed.length <= 254 && EMAIL_RE.test(trimmed)
}

export function getEmailConfigStatus(): EmailConfigStatus {
  const apiKey = process.env.RESEND_API_KEY?.trim() || ''
  const from = process.env.AG_EMAIL_FROM?.trim() || DEFAULT_AG_EMAIL_FROM
  const replyTo = process.env.AG_EMAIL_REPLY_TO?.trim() || null
  const domainMatch = from.match(/@([a-z0-9.-]+)/i)
  return {
    configured: Boolean(apiKey),
    provider: apiKey ? 'resend' : 'log-only',
    from,
    replyTo,
    domain: domainMatch?.[1] ?? DEFAULT_AG_EMAIL_DOMAIN,
  }
}

async function ensureEmailLogTable(): Promise<void> {
  if (globalThis.__agEmailLogTableReady) return
  const pool = await getSharedPostgresPool()
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ag_email_log (
      id BIGSERIAL PRIMARY KEY,
      user_id TEXT NOT NULL,
      recipient_domain TEXT,
      template TEXT NOT NULL,
      provider TEXT NOT NULL,
      status TEXT NOT NULL,
      external_id TEXT,
      error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `)
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_ag_email_log_user_created
      ON ag_email_log (user_id, created_at DESC);
  `)
  globalThis.__agEmailLogTableReady = true
}

export async function getUserEmailQuota24h(userId: string): Promise<{
  used: number
  remaining: number
  limit: number
}> {
  await ensureEmailLogTable()
  const pool = await getSharedPostgresPool()
  const res = await pool.query<{ used_count: string }>(
    `
      SELECT COUNT(*)::text AS used_count
      FROM ag_email_log
      WHERE user_id = $1
        AND status IN ('sent', 'logged')
        AND created_at > NOW() - INTERVAL '24 hours'
    `,
    [userId],
  )
  const used = Math.max(0, Number.parseInt(res.rows[0]?.used_count ?? '0', 10) || 0)
  return {
    used,
    remaining: Math.max(0, AG_EMAIL_DAILY_LIMIT - used),
    limit: AG_EMAIL_DAILY_LIMIT,
  }
}

async function recordEmailLog(entry: {
  userId: string
  toEmail: string
  template: string
  provider: 'resend' | 'log-only'
  status: 'sent' | 'logged' | 'failed'
  externalId?: string | null
  error?: string | null
}): Promise<void> {
  try {
    await ensureEmailLogTable()
    const pool = await getSharedPostgresPool()
    const domain = entry.toEmail.split('@')[1]?.trim().toLowerCase() || null
    await pool.query(
      `
        INSERT INTO ag_email_log (
          user_id,
          recipient_domain,
          template,
          provider,
          status,
          external_id,
          error
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
      `,
      [
        entry.userId,
        domain,
        entry.template,
        entry.provider,
        entry.status,
        entry.externalId ?? null,
        entry.error ? entry.error.slice(0, 300) : null,
      ],
    )
  } catch (err) {
    console.warn('[ag-email] Failed to record ag_email_log:', err)
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }
    return map[ch]
  })
}

async function sendViaResendOrLog(params: {
  userId: string
  to: string
  subject: string
  html: string
  text: string
  template: string
  skipQuota?: boolean
}): Promise<SendEmailResult> {
  const recipient = params.to.trim().toLowerCase()
  if (!isValidEmailAddress(recipient)) {
    const err = new Error('Virheellinen sähköpostiosoite.') as Error & { statusCode?: number }
    err.statusCode = 400
    throw err
  }

  const quota = await getUserEmailQuota24h(params.userId)
  if (!params.skipQuota && quota.remaining <= 0) {
    const err = new Error(
      `Sähköpostien päiväkiintiö (${AG_EMAIL_DAILY_LIMIT} / 24 h) on täynnä.`,
    ) as Error & { statusCode?: number }
    err.statusCode = 429
    throw err
  }

  const config = getEmailConfigStatus()
  const apiKey = process.env.RESEND_API_KEY?.trim() || ''

  if (!apiKey) {
    console.info(
      `[ag-email:log-only] template=${params.template} from="${config.from}" to="${recipient}" subject="${params.subject}"`,
    )
    await recordEmailLog({
      userId: params.userId,
      toEmail: recipient,
      template: params.template,
      provider: 'log-only',
      status: 'logged',
    })
    return {
      delivered: false,
      mode: 'log-only',
      from: config.from,
      messageId: null,
      remaining24h: Math.max(0, quota.remaining - 1),
      limit24h: quota.limit,
    }
  }

  const body: Record<string, unknown> = {
    from: config.from,
    to: [recipient],
    subject: params.subject,
    html: params.html,
    text: params.text,
  }
  if (config.replyTo) {
    body.reply_to = config.replyTo
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 15_000)

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    })

    const payload = (await response.json().catch(() => ({}))) as {
      id?: string
      message?: string
      name?: string
    }

    if (!response.ok) {
      const reason = payload.message || `Resend API virhe (HTTP ${response.status})`
      await recordEmailLog({
        userId: params.userId,
        toEmail: recipient,
        template: params.template,
        provider: 'resend',
        status: 'failed',
        error: reason,
      })
      const err = new Error(reason) as Error & { statusCode?: number }
      err.statusCode = response.status === 429 ? 429 : 502
      throw err
    }

    const messageId = typeof payload.id === 'string' ? payload.id : null
    await recordEmailLog({
      userId: params.userId,
      toEmail: recipient,
      template: params.template,
      provider: 'resend',
      status: 'sent',
      externalId: messageId,
    })

    return {
      delivered: true,
      mode: 'resend',
      from: config.from,
      messageId,
      remaining24h: Math.max(0, quota.remaining - 1),
      limit24h: quota.limit,
    }
  } finally {
    clearTimeout(timeout)
  }
}

export async function sendCoParentInviteEmail(params: {
  userId: string
  toEmail: string
  inviteeName: string
  inviterName: string
  familyName: string
  inviteCode: string
  siteUrl: string
}): Promise<SendEmailResult> {
  const safeFamily = escapeHtml(params.familyName)
  const safeInviter = escapeHtml(params.inviterName)
  const safeInvitee = escapeHtml(params.inviteeName)
  const safeCode = escapeHtml(params.inviteCode)
  const safeUrl = escapeHtml(params.siteUrl)

  const subject = `${params.inviterName} kutsui sinut perheprofiiliin (${params.familyName}) — PerhePiiri`
  const text = [
    `Hei ${params.inviteeName},`,
    '',
    `${params.inviterName} kutsui sinut mukaan perheprofiiliin "${params.familyName}" PerhePiiri-palvelussa.`,
    '',
    `Kutsukoodi: ${params.inviteCode}`,
    `Avaa PerhePiiri: ${params.siteUrl}`,
    '',
    'Jos et odottanut tätä kutsua, voit jättää tämän viestin huomiotta.',
  ].join('\n')

  const html = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#F7F6F3;color:#2E211B;">
      <div style="background:#9E4B16;color:#FFFFFF;padding:18px 22px;border-radius:16px 16px 0 0;">
        <div style="font-size:12px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;opacity:0.9;">PerhePiiri</div>
        <h1 style="margin:6px 0 0;font-size:20px;line-height:1.3;">Kutsu perheprofiiliin</h1>
      </div>
      <div style="background:#FFFFFF;padding:22px;border:1px solid #DED9D0;border-top:none;border-radius:0 0 16px 16px;">
        <p style="margin:0 0 12px;font-size:15px;">Hei ${safeInvitee},</p>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.55;">
          <strong>${safeInviter}</strong> kutsui sinut mukaan perheprofiiliin <strong>${safeFamily}</strong> PerhePiiri-palvelussa.
        </p>
        <div style="background:#E7F1EF;border:1px solid #9CB9B7;border-radius:12px;padding:12px 16px;margin:0 0 18px;">
          <div style="font-size:11px;font-weight:700;color:#1A3C34;text-transform:uppercase;">Kutsukoodi</div>
          <div style="font-family:monospace;font-size:18px;font-weight:800;color:#1A3C34;margin-top:4px;">${safeCode}</div>
        </div>
        <a href="${safeUrl}" style="display:inline-block;background:#2F5D50;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 20px;border-radius:12px;">
          Avaa PerhePiiri
        </a>
        <p style="margin:18px 0 0;font-size:12px;color:#574941;">
          Jos et odottanut tätä kutsua, voit jättää tämän viestin huomiotta.
        </p>
      </div>
    </div>
  `

  return sendViaResendOrLog({
    userId: params.userId,
    to: params.toEmail,
    subject,
    html,
    text,
    template: 'coparent-invite',
  })
}

export async function sendSupportTestEmail(params: {
  actorId: string
  toEmail: string
  siteUrl: string
}): Promise<SendEmailResult> {
  const config = getEmailConfigStatus()
  const nowFi = new Date().toLocaleString('fi-FI', { dateStyle: 'short', timeStyle: 'medium' })
  const subject = `PerhePiiri testisähköposti (${config.domain}) — ${nowFi}`
  const text = [
    'Tämä on PerhePiiri-tukikonsolin testisähköposti.',
    `Lähettäjä: ${config.from}`,
    `Ympäristö: ${params.siteUrl}`,
    `Aikaleima: ${nowFi}`,
  ].join('\n')

  const html = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#F7F6F3;color:#2E211B;">
      <div style="background:#2F5D50;color:#FFFFFF;padding:16px 20px;border-radius:16px 16px 0 0;">
        <h1 style="margin:0;font-size:18px;">PerhePiiri · Sähköpostitesti OK</h1>
      </div>
      <div style="background:#FFFFFF;padding:20px;border:1px solid #DED9D0;border-top:none;border-radius:0 0 16px 16px;font-size:14px;line-height:1.55;">
        <p style="margin:0 0 10px;">Resend-sähköpostin lähetys toimii oikein.</p>
        <ul style="margin:0;padding-left:18px;color:#574941;font-size:13px;">
          <li><strong>Lähettäjä:</strong> ${escapeHtml(config.from)}</li>
          <li><strong>Alidomaini:</strong> ${escapeHtml(config.domain)}</li>
          <li><strong>Ympäristö:</strong> ${escapeHtml(params.siteUrl)}</li>
          <li><strong>Aikaleima:</strong> ${escapeHtml(nowFi)}</li>
        </ul>
      </div>
    </div>
  `

  return sendViaResendOrLog({
    userId: params.actorId,
    to: params.toEmail,
    subject,
    html,
    text,
    template: 'tuki-test',
    skipQuota: true,
  })
}
