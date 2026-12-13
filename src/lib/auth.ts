import NextAuth, { CredentialsSignin } from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import { prisma } from '@/lib/db'
import { type Role } from '@/lib/roles'
import { DUMMY_HASH, verifyPassword } from '@/lib/password'
import { clearBucket, clientIp, hit, peek } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { normalizePhone } from '@/lib/phone'
import { verifyLoginOtp } from '@/lib/otp'
import { revalidateToken, seatRole, SESSION_MAX_AGE_SECONDS, type SessionToken } from '@/lib/session-token'

declare module 'next-auth' {
  interface User {
    mobile: string
    platform: boolean
    tokenVersion?: number
    societyId: string | null
    role: Role | null
  }
  interface Session {
    user: {
      id: string
      name: string
      email: string
      mobile: string
      platform: boolean
      /** The society the person is working in now, and their role there. Null until they pick one. */
      societyId: string | null
      role: Role | null
    }
  }
}

declare module '@auth/core/jwt' {
  interface JWT {
    id?: string
    mobile?: string
    platform?: boolean
    societyId?: string | null
    role?: Role | null
    tv?: number
    checkedAt?: number
  }
}

/** Shown to the person at the login screen (see app/login/page.tsx). */
export class TooManyAttempts extends CredentialsSignin {
  code = 'too_many_attempts'
}

const WINDOW_MS = 15 * 60 * 1000
const MAX_FAILURES_PER_ACCOUNT = 10
const MAX_ATTEMPTS_PER_IP = 30

/** The society someone lands in after signing in: the one they used last, else their first. */
export async function defaultSeat(user: { id: string; isPlatformAdmin: boolean; lastSocietyId: string | null }): Promise<{ societyId: string; role: Role } | null> {
  const memberships = await prisma.societyMembership.findMany({
    where: { userId: user.id, isActive: true, society: { isActive: true } },
    orderBy: { createdAt: 'asc' },
    select: { societyId: true, role: true },
  })
  const pick = memberships.find((m) => m.societyId === user.lastSocietyId) ?? memberships[0]
  if (pick) return { societyId: pick.societyId, role: seatRole(user, pick.role)! }
  if (user.isPlatformAdmin) {
    const society = await prisma.society.findFirst({ where: user.lastSocietyId ? { id: user.lastSocietyId } : { isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true } })
    return society ? { societyId: society.id, role: 'PLATFORM' } : null
  }
  return null
}

type FoundUser = NonNullable<Awaited<ReturnType<typeof findUser>>>
const findUser = (where: { mobile: string } | { email: string }) =>
  prisma.user.findFirst({
    where: 'email' in where ? { email: { equals: where.email, mode: 'insensitive' } } : where,
    select: { id: true, name: true, email: true, mobile: true, password: true, isActive: true, isPlatformAdmin: true, tokenVersion: true, lastSocietyId: true },
  })

async function signedIn(user: FoundUser) {
  const seat = await defaultSeat(user)
  if (!seat && !user.isPlatformAdmin) return null // no society to work in
  return {
    id: user.id, name: user.name, email: user.email ?? '', mobile: user.mobile, platform: user.isPlatformAdmin,
    tokenVersion: user.tokenVersion, societyId: seat?.societyId ?? null, role: seat?.role ?? null,
  }
}

export const { handlers, auth, signIn, signOut, unstable_update } = NextAuth({
  trustHost: true,
  providers: [
    // Mobile number (or e-mail) and password
    Credentials({
      id: 'password',
      name: 'Password',
      credentials: { login: { label: 'Mobile or email' }, password: { label: 'Password', type: 'password' } },
      async authorize(credentials, request) {
        if (typeof credentials?.login !== 'string' || typeof credentials?.password !== 'string') return null
        const login = credentials.login.trim().toLowerCase()
        if (!login || !credentials.password) return null
        const phone = normalizePhone(login)
        const where = login.includes('@') ? { email: login } : phone.ok && phone.value ? { mobile: phone.value } : null
        if (!where) return null

        const ip = request ? clientIp(request) : 'unknown'
        const accountBucket = `login:acct:${login}`
        if (!(await hit(`login:ip:${ip}`, MAX_ATTEMPTS_PER_IP, WINDOW_MS)).ok) throw new TooManyAttempts()
        const failures = await peek(accountBucket)
        if (failures && failures.count >= MAX_FAILURES_PER_ACCOUNT) throw new TooManyAttempts()

        const user = await findUser(where)
        // Always run a password check, even for an unknown account, so the response time does not reveal who exists
        const passwordOk = await verifyPassword(credentials.password, user?.password ?? DUMMY_HASH)
        if (!user || !user.isActive || !user.password || !passwordOk) {
          await hit(accountBucket, MAX_FAILURES_PER_ACCOUNT, WINDOW_MS)
          return null
        }
        await clearBucket(accountBucket)
        return signedIn(user)
      },
    }),
    // Mobile number and the code sent on WhatsApp (lib/otp.ts)
    Credentials({
      id: 'otp',
      name: 'WhatsApp code',
      credentials: { mobile: { label: 'Mobile' }, code: { label: 'Code' } },
      async authorize(credentials, request) {
        if (typeof credentials?.mobile !== 'string' || typeof credentials?.code !== 'string') return null
        const phone = normalizePhone(credentials.mobile)
        if (!phone.ok || !phone.value) return null
        const ok = await verifyLoginOtp(phone.value, credentials.code, request ? clientIp(request) : 'unknown')
        if (!ok) return null
        const user = await findUser({ mobile: phone.value })
        if (!user || !user.isActive) return null
        return signedIn(user)
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id
        token.mobile = user.mobile
        token.platform = user.platform
        token.societyId = user.societyId
        token.role = user.role
        token.tv = user.tokenVersion ?? 0
        token.checkedAt = Date.now()
        return token
      }
      // Switching society (lib/society-switch.ts calls unstable_update): checked against the database, never trusted
      if (trigger === 'update' && session && typeof session.societyId === 'string' && token.id) {
        const account = await prisma.user.findUnique({ where: { id: token.id }, select: { isPlatformAdmin: true } })
        const membership = await prisma.societyMembership.findFirst({ where: { userId: token.id, societyId: session.societyId, isActive: true, society: { isActive: true } }, select: { role: true } })
        const society = await prisma.society.findUnique({ where: { id: session.societyId }, select: { isActive: true } })
        const role = account && society?.isActive ? seatRole(account, membership?.role) : null
        if (role) {
          token.societyId = session.societyId
          token.role = role
          await prisma.user.update({ where: { id: token.id }, data: { lastSocietyId: session.societyId } })
        }
        return token
      }
      try {
        return (await revalidateToken(token as SessionToken, async (id, societyId) => {
          const account = await prisma.user.findUnique({ where: { id }, select: { isActive: true, isPlatformAdmin: true, tokenVersion: true } })
          if (!account || !societyId) return { account, membershipRole: null, societyActive: false }
          const [membership, society] = await Promise.all([
            prisma.societyMembership.findFirst({ where: { userId: id, societyId, isActive: true }, select: { role: true } }),
            prisma.society.findUnique({ where: { id: societyId }, select: { isActive: true } }),
          ])
          return { account, membershipRole: membership?.role ?? null, societyActive: !!society?.isActive }
        })) as typeof token | null
      } catch (err) {
        // Database unreachable: keep the session rather than signing everyone out; it is re-checked on the next request.
        logger.error({ err }, 'Could not re-check the account behind a session')
        return token
      }
    },
    session({ session, token }) {
      if (token) {
        session.user.id = token.id as string
        session.user.mobile = token.mobile ?? ''
        session.user.platform = !!token.platform
        session.user.societyId = token.societyId ?? null
        session.user.role = token.role ?? null
      }
      return session
    },
  },
  pages: { signIn: '/login' },
  session: { strategy: 'jwt', maxAge: SESSION_MAX_AGE_SECONDS, updateAge: 60 * 60 },
})
