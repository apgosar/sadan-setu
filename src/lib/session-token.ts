import { normalizeRole, type Role } from '@/lib/roles'

/**
 * Sessions are signed tokens that live in the browser, so on their own they outlive everything that happens to the
 * account afterwards. The token carries the account's `tokenVersion`, and at most once a minute the account and its
 * membership of the current society are re-read:
 *   - account missing or deactivated, or tokenVersion changed -> the session ends
 *   - membership of the current society ended -> the session stays, with no society (the person picks another)
 *   - role changed -> the new role applies immediately
 */
export const REVALIDATE_MS = 60_000
export const SESSION_MAX_AGE_DAYS = 30
export const SESSION_MAX_AGE_SECONDS = Number(process.env.SESSION_MAX_AGE_SECONDS ?? SESSION_MAX_AGE_DAYS * 24 * 60 * 60)

export interface SessionToken {
  id?: string
  societyId?: string | null
  role?: Role | null
  platform?: boolean
  tv?: number
  checkedAt?: number
  [key: string]: unknown
}

export interface AccountSnapshot {
  isActive: boolean
  isPlatformAdmin: boolean
  tokenVersion: number
}

export interface Seat {
  societyId: string
  role: Role
}

/** The role a user has in a society: their membership's, or PLATFORM for a platform admin. Null when they have none. */
export function seatRole(account: { isPlatformAdmin: boolean }, membershipRole: string | null | undefined): Role | null {
  if (account.isPlatformAdmin) return 'PLATFORM'
  return membershipRole ? normalizeRole(membershipRole) : null
}

export async function revalidateToken(
  token: SessionToken,
  load: (id: string, societyId: string | null) => Promise<{ account: AccountSnapshot | null; membershipRole: string | null; societyActive: boolean }>,
  now = Date.now(),
): Promise<SessionToken | null> {
  if (!token.id) return null
  if (now - (token.checkedAt ?? 0) < REVALIDATE_MS) return token

  const { account, membershipRole, societyActive } = await load(token.id, token.societyId ?? null)
  if (!account || !account.isActive || account.tokenVersion !== token.tv) return null
  const role = token.societyId && societyActive ? seatRole(account, membershipRole) : null
  return { ...token, platform: account.isPlatformAdmin, societyId: role ? token.societyId : null, role, checkedAt: now }
}
