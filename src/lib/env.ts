/**
 * Startup environment variable validation. Imported by lib/db.ts, so a missing setting is reported when the server
 * starts instead of failing later deep inside a library. New variables go here and in the .env*.example files.
 */
import { getSharedSecret } from './internal-auth'

interface EnvVar {
  key: string
  required: boolean
  description: string
}

const ENV_VARS: EnvVar[] = [
  { key: 'DATABASE_URL', required: true, description: 'PostgreSQL connection string' },
  { key: 'NEXTAUTH_SECRET', required: true, description: 'NextAuth JWT signing secret (min 32 chars)' },
  { key: 'NEXTAUTH_URL', required: true, description: 'Canonical URL of the application' },
  { key: 'APP_URL', required: true, description: 'Public application URL' },
  { key: 'CRON_SECRET', required: false, description: 'Bearer token for scheduled jobs and server-to-server document fetches' },
  { key: 'STORAGE_PROVIDER', required: false, description: 'local | gcs | s3' },
  { key: 'GUPSHUP_API_KEY', required: false, description: 'Gupshup API key' },
  { key: 'GUPSHUP_SOURCE', required: false, description: 'WhatsApp business number messages are sent from (country code, digits only)' },
  { key: 'GUPSHUP_APP_NAME', required: false, description: 'Gupshup app name of that number' },
  { key: 'GUPSHUP_TEMPLATE_LOGIN_OTP', required: false, description: 'Gupshup Authentication template ID of login_otp' },
  { key: 'GUPSHUP_TEMPLATE_MAINTENANCE_BILL', required: false, description: 'Gupshup template ID of maintenance_bill (bill PDF on WhatsApp)' },
  { key: 'GUPSHUP_TEMPLATE_PAYMENT_RECEIPT', required: false, description: 'Gupshup template ID of payment_receipt (receipt PDF on WhatsApp)' },
  { key: 'GUPSHUP_TEMPLATE_SOCIETY_NOTICE', required: false, description: 'Gupshup template ID of society_notice (a new notice to members)' },
  { key: 'GUPSHUP_TEMPLATE_PAYMENT_REMINDER', required: false, description: 'Gupshup template ID of payment_reminder (reminder of unpaid dues)' },
  { key: 'GUPSHUP_TEMPLATE_REDEV_COMPARISON', required: false, description: 'Gupshup template ID of redevelopment_comparison (the comparison PDF to the committee)' },
  { key: 'GUPSHUP_WEBHOOK_SECRET', required: false, description: 'Secret in the callback address given to Gupshup (16+ characters)' },
  { key: 'GEMINI_API_KEY', required: false, description: 'Google Gemini API key, for reading payment screenshots and cheques' },
  { key: 'GEMINI_MODEL', required: false, description: 'Gemini model that reads payment photos (default gemini-2.5-flash)' },
  { key: 'PUPPETEER_EXECUTABLE_PATH', required: false, description: 'Chrome or Chromium used to make PDF bills and receipts; blank = the one Puppeteer installs' },
]

export function validateEnv(): void {
  if (process.env.NODE_ENV === 'test') return
  if (process.env.NEXT_PHASE === 'phase-production-build' || process.env.npm_lifecycle_event === 'build') return

  const errors = ENV_VARS.filter((v) => v.required && !process.env[v.key]).map((v) => `  ✗ ${v.key} — ${v.description}`)
  const warnings: string[] = []
  if (!getSharedSecret()) warnings.push('  ⚠ CRON_SECRET is missing or shorter than 16 characters: scheduled jobs will be refused')
  const secret = process.env.NEXTAUTH_SECRET
  if (secret && secret.length < 32) warnings.push('  ⚠ NEXTAUTH_SECRET is shorter than 32 characters')
  for (const key of ['NEXTAUTH_URL', 'APP_URL']) {
    const value = process.env[key]
    if (!value) continue
    try { new URL(value) } catch { errors.push(`  ✗ ${key} is not a valid URL`) }
  }

  if (warnings.length > 0) console.warn(`[env] Warnings:\n${warnings.join('\n')}`) // runs before the logger is configured
  if (errors.length > 0) throw new Error(`[env] Missing or invalid environment variables:\n${errors.join('\n')}`)
}

validateEnv()
