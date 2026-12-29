import { logger } from '@/lib/logger'
/**
 * WhatsApp through Gupshup (a WhatsApp Business Solution Provider), using its template message API.
 * Every message the app sends is an approved template, so each is sent by the template's ID from the Gupshup console.
 *
 * Required env vars (all three, or the message is only simulated):
 *   GUPSHUP_API_KEY   — the account's API key
 *   GUPSHUP_SOURCE    — the WhatsApp business number the messages come from, with country code, digits only
 *   GUPSHUP_APP_NAME  — the name of that number's app in the Gupshup console
 * and the template ID of each template (see TEMPLATE_ENV below).
 */

/**
 * The approved templates the app sends, by the name they are known by here.
 * LOGIN_OTP_TEMPLATE: an Authentication template with a Copy Code button; params [code, code].
 * Note for Gupshup/Meta template wording: never place a {{variable}} at the very start or very end of a template body (even followed only by punctuation).
 */
export const LOGIN_OTP_TEMPLATE = 'login_otp'

/**
 * MAINTENANCE_BILL_TEMPLATE: Utility template with a DOCUMENT header (the bill PDF). Body:
 *   Dear Member, the maintenance bill of {{1}} for unit {{2}} for {{3}} is attached. Amount payable: ₹{{4}}, due by {{5}}.
 *   Please pay by the due date to avoid interest. Thank you.
 * params [society name, unit, period, amount, due date]
 */
export const MAINTENANCE_BILL_TEMPLATE = 'maintenance_bill'

/**
 * PAYMENT_RECEIPT_TEMPLATE: Utility template with a DOCUMENT header (the receipt PDF). Body:
 *   Dear Member, {{1}} has received ₹{{2}} for unit {{3}} on {{4}}. Receipt {{5}} is attached. Thank you for your payment.
 * params [society name, amount, unit, date, receipt no.]
 */
export const PAYMENT_RECEIPT_TEMPLATE = 'payment_receipt'

/**
 * REDEV_COMPARISON_TEMPLATE: Utility template with a DOCUMENT header (the comparison PDF). Body:
 *   Dear Committee Member, the comparison of {{1}} redevelopment proposals for {{2}} is attached for your review.
 *   Please go through it before the committee meeting. Thank you.
 * params [number of proposals, society name]
 */
export const REDEV_COMPARISON_TEMPLATE = 'redevelopment_comparison'

/**
 * PAYMENT_REMINDER_TEMPLATE: Utility template, text only. Body:
 *   Dear Member, this is a reminder from {{1}}. Dues of ₹{{2}} for unit {{3}} are unpaid as on {{4}}.
 *   Please pay soon to avoid interest. If you have already paid, please send the payment details to the society office. Thank you.
 * params [society name, amount, unit, date]
 */
export const PAYMENT_REMINDER_TEMPLATE = 'payment_reminder'

/**
 * SOCIETY_NOTICE_TEMPLATE: Utility template, text only. Body:
 *   Dear Member, there is a new notice from {{1}}: {{2}}. Sign in to Sadan Setu or ask the society office to read it in full. Thank you.
 * params [society name, title of the notice]
 */
export const SOCIETY_NOTICE_TEMPLATE = 'society_notice'

/** The env var that holds the Gupshup template ID (a UUID) of each template. */
export const TEMPLATE_ENV: Record<string, string> = {
  [LOGIN_OTP_TEMPLATE]: 'GUPSHUP_TEMPLATE_LOGIN_OTP',
  [MAINTENANCE_BILL_TEMPLATE]: 'GUPSHUP_TEMPLATE_MAINTENANCE_BILL',
  [PAYMENT_RECEIPT_TEMPLATE]: 'GUPSHUP_TEMPLATE_PAYMENT_RECEIPT',
  [PAYMENT_REMINDER_TEMPLATE]: 'GUPSHUP_TEMPLATE_PAYMENT_REMINDER',
  [SOCIETY_NOTICE_TEMPLATE]: 'GUPSHUP_TEMPLATE_SOCIETY_NOTICE',
  [REDEV_COMPARISON_TEMPLATE]: 'GUPSHUP_TEMPLATE_REDEV_COMPARISON',
}

/** Resolve the Gupshup template ID for a template from its env var. */
export function resolveTemplateId(templateName: string): string | undefined {
  const envName = TEMPLATE_ENV[templateName]
  return (envName ? process.env[envName]?.trim() : undefined) || undefined
}

const SEND_URL = 'https://api.gupshup.io/wa/api/v1/template/msg'
const TIMEOUT_MS = 30_000

export interface WhatsAppMessage {
  to: string           // phone with country code, no +  e.g. "919876543210"
  message: string      // plain-text version of the message (logged only; the template wording is fixed)
  templateName: string // one of the templates above
  templateBodyParams?: string[]    // ordered list of {{1}}, {{2}}, {{3}} values
  documentHeaderUrl?: string       // the template's DOCUMENT header: a publicly accessible PDF URL
  documentHeaderFilename?: string  // filename shown in WhatsApp (e.g. "Demand_Letter.pdf")
}

export interface WhatsAppResult {
  messageId: string
  status: string
}

/** True when the account is set up (key, number and app name): otherwise messages are only simulated. */
export function whatsappConfigured(): boolean {
  return !!(process.env.GUPSHUP_API_KEY && process.env.GUPSHUP_SOURCE && process.env.GUPSHUP_APP_NAME)
}

export async function sendWhatsApp(msg: WhatsAppMessage): Promise<WhatsAppResult> {
  // Simulation mode: log only, when the account is not configured
  if (!whatsappConfigured()) {
    logger.info({ to: `…${msg.to.slice(-4)}`, hasDocument: !!msg.documentHeaderUrl }, 'WhatsApp simulation: message not sent (no credentials configured)')
    return { messageId: `sim_${Date.now()}`, status: 'simulated' }
  }

  const templateId = resolveTemplateId(msg.templateName)
  if (!templateId) throw new Error(`WhatsApp template ID is not set for ${msg.templateName}`)

  const form = new URLSearchParams({
    channel: 'whatsapp',
    source: process.env.GUPSHUP_SOURCE!.replace(/\D/g, ''),
    destination: msg.to.replace(/\D/g, ''),
    'src.name': process.env.GUPSHUP_APP_NAME!,
    template: JSON.stringify({ id: templateId, params: msg.templateBodyParams ?? [] }),
  })
  if (msg.documentHeaderUrl) {
    form.set('message', JSON.stringify({ type: 'document', document: { link: msg.documentHeaderUrl, filename: msg.documentHeaderFilename ?? 'Document.pdf' } }))
  }

  const res = await fetch(SEND_URL, {
    method: 'POST',
    headers: { apikey: process.env.GUPSHUP_API_KEY!, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })

  const text = await res.text()
  let data: { status?: string; messageId?: string; message?: string } | null = null
  try { data = JSON.parse(text) } catch { /* not JSON: reported below */ }

  // Gupshup accepts the message here and reports delivery later (its callback); "accepted" is all that is known now
  if (!res.ok || !data?.messageId) {
    throw new Error(`WhatsApp API error: ${data?.message || data?.status || `HTTP ${res.status}`}`)
  }
  return { messageId: data.messageId, status: 'sent' }
}

const SESSION_URL = 'https://api.gupshup.io/wa/api/v1/msg'

/**
 * A plain text message, with no template. WhatsApp allows this only within 24 hours of the person's own last message
 * (a reply to them); the callback's auto-reply is the one user of it.
 */
export async function sendWhatsAppText(to: string, text: string): Promise<WhatsAppResult> {
  if (!whatsappConfigured()) {
    logger.info({ to: `…${to.slice(-4)}` }, 'WhatsApp simulation: reply not sent (no credentials configured)')
    return { messageId: `sim_${Date.now()}`, status: 'simulated' }
  }
  const form = new URLSearchParams({
    channel: 'whatsapp',
    source: process.env.GUPSHUP_SOURCE!.replace(/\D/g, ''),
    destination: to.replace(/\D/g, ''),
    'src.name': process.env.GUPSHUP_APP_NAME!,
    message: JSON.stringify({ type: 'text', text }),
  })
  const res = await fetch(SESSION_URL, {
    method: 'POST',
    headers: { apikey: process.env.GUPSHUP_API_KEY!, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const text2 = await res.text()
  let data: { status?: string; messageId?: string; message?: string } | null = null
  try { data = JSON.parse(text2) } catch { /* not JSON: reported below */ }
  if (!res.ok || !data?.messageId) throw new Error(`WhatsApp API error: ${data?.message || data?.status || `HTTP ${res.status}`}`)
  return { messageId: data.messageId, status: 'sent' }
}
