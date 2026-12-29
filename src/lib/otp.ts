import crypto from 'crypto'
import { prisma } from '@/lib/db'
import { fail } from '@/lib/errors'
import { memberSocieties } from '@/lib/member/access'
import { logger } from '@/lib/logger'
import { normalizePhone, PHONE_ERROR, whatsappDigits } from '@/lib/phone'
import { clearBucket, clientIp, hit, peek } from '@/lib/rate-limit'
import { LOGIN_OTP_TEMPLATE, resolveTemplateId, sendWhatsApp, whatsappConfigured } from '@/lib/whatsapp'

/**
 * Sign-in with a 6-digit code sent on WhatsApp. Only an active office bearer, a platform admin, or an owner on record in
 * a society that lets members sign in is sent a code; the code is stored as a keyed hash, lives 5 minutes, allows 5 tries and is used once.
 */
const OTP_TTL_MS = 5 * 60 * 1000
const MAX_REQUESTS_PER_MOBILE = 5
const MAX_REQUESTS_PER_IP = 15
const MAX_VERIFY_ATTEMPTS = 5
const RATE_WINDOW_MS = 15 * 60 * 1000

type HeaderSource = { headers: { get(name: string): string | null } }

function hashOtp(mobile: string, code: string): string {
  const secret = process.env.NEXTAUTH_SECRET ?? 'dev-only-otp-secret'
  return crypto.createHmac('sha256', `society-otp-v1:${secret}`).update(`${mobile}:${code}`).digest('hex')
}

const sameHex = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))

/** The stored form of a typed mobile number ("9876543210"), or a 400 error. */
export function parseMobile(raw: string): string {
  const parsed = normalizePhone(raw)
  if (!parsed.ok || !parsed.value) throw fail('invalid', PHONE_ERROR)
  return parsed.value
}

/** Can this mobile number sign in at all? */
async function signInAllowed(mobile: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { mobile },
    select: { isActive: true, isPlatformAdmin: true, memberships: { where: { isActive: true, role: { not: 'MEMBER' } }, select: { id: true }, take: 1 } },
  })
  if (user && !user.isActive) return false
  return !!user?.isPlatformAdmin || !!user?.memberships.length || (await memberSocieties(mobile)).length > 0
}

export async function requestLoginOtp(rawMobile: string, req: HeaderSource): Promise<{ maskedMobile: string; simulated: boolean }> {
  const mobile = parseMobile(rawMobile)
  if (!(await hit(`otp:ip:${clientIp(req)}`, MAX_REQUESTS_PER_IP, RATE_WINDOW_MS)).ok) throw fail('tooManyRequests')
  if (!(await hit(`otp:mobile:${mobile}`, MAX_REQUESTS_PER_MOBILE, RATE_WINDOW_MS)).ok) {
    throw fail('tooManyRequests', 'Too many codes requested for this number. Wait 15 minutes and try again')
  }
  const maskedMobile = `••••••${mobile.slice(-4)}`
  // Only a developer's own computer can do without WhatsApp: there the code is written to the server log
  const canSend = whatsappConfigured() ? !!resolveTemplateId(LOGIN_OTP_TEMPLATE) : process.env.NODE_ENV !== 'production'
  if (!canSend) throw fail('unavailable', 'Sign-in codes on WhatsApp are not available yet. Sign in with your password, or ask the person who set up your society')
  // Same answer whether or not the number is registered, so the form cannot be used to find out who is registered
  if (!(await signInAllowed(mobile))) return { maskedMobile, simulated: !whatsappConfigured() }

  const code = String(crypto.randomInt(100_000, 1_000_000))
  if (Math.random() < 0.05) {
    void prisma.loginOtp.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 86_400_000) } } }).catch(() => undefined)
  }
  const row = await prisma.loginOtp.create({ data: { mobile, codeHash: hashOtp(mobile, code), expiresAt: new Date(Date.now() + OTP_TTL_MS) } })

  try {
    const res = await sendWhatsApp({ to: whatsappDigits(mobile), message: `${code} is your sign-in code.`, templateName: LOGIN_OTP_TEMPLATE, templateBodyParams: [code, code] })
    const simulated = res.status === 'simulated'
    if (simulated && process.env.NODE_ENV !== 'production') logger.info({ mobile: `…${mobile.slice(-4)}`, otp: code }, 'Sign-in code (simulation mode)')
    return { maskedMobile, simulated }
  } catch (err) {
    logger.error({ err, otpId: row.id }, 'Could not send the sign-in code on WhatsApp')
    await prisma.loginOtp.delete({ where: { id: row.id } }).catch(() => undefined)
    throw fail('unavailable', 'Could not send the code on WhatsApp right now. Try again in a moment')
  }
}

/** Checks a code; true when it is right (and it is then used up). Never throws for a wrong code. */
export async function verifyLoginOtp(mobile: string, rawCode: string, ip: string): Promise<boolean> {
  const code = rawCode.replace(/\s+/g, '')
  if (!/^\d{6}$/.test(code)) return false
  if (!(await hit(`otp-verify:ip:${ip}`, 30, RATE_WINDOW_MS)).ok) return false
  const failBucket = `otp-verify:mobile:${mobile}`
  const failures = await peek(failBucket)
  if (failures && failures.count >= 10) return false

  const latest = await prisma.loginOtp.findFirst({ where: { mobile, consumedAt: null }, orderBy: { createdAt: 'desc' } })
  if (!latest || latest.expiresAt <= new Date() || latest.attempts >= MAX_VERIFY_ATTEMPTS || !sameHex(latest.codeHash, hashOtp(mobile, code))) {
    if (latest) await prisma.loginOtp.update({ where: { id: latest.id }, data: { attempts: { increment: 1 } } })
    await hit(failBucket, 10, RATE_WINDOW_MS)
    return false
  }
  const { count } = await prisma.loginOtp.updateMany({ where: { id: latest.id, consumedAt: null }, data: { consumedAt: new Date() } })
  if (count !== 1) return false
  await clearBucket(failBucket)
  return true
}
