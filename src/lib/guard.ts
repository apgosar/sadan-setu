import { auth } from '@/lib/auth'
import { apiError } from '@/lib/api-error'
import { can, type Permission } from '@/lib/authz'
import { normalizeRole, type Role } from '@/lib/roles'

export interface GuardUser {
  id: string
  name: string
  mobile: string
  platform: boolean
  /** The society the request works in: every route except the platform ones has one. */
  societyId: string
  role: Role
}

/**
 * Route guard: `const guard = await requireRole('records'); if ('error' in guard) return guard.error`.
 * 401 when nobody is signed in, 403 when they have not picked a society or their role there is not allowed.
 */
export async function requireRole(permission: Permission): Promise<{ user: GuardUser } | { error: Response }> {
  const session = await auth()
  if (!session?.user) return { error: apiError('unauthorized') }
  const { societyId } = session.user
  // Platform routes work across societies, so they need no society picked (the first society is made through them)
  if (permission === 'platform') {
    if (!session.user.platform) return { error: apiError('forbidden') }
    return { user: { id: session.user.id, name: session.user.name, mobile: session.user.mobile, platform: true, societyId: societyId ?? '', role: 'PLATFORM' } }
  }
  if (!societyId || !session.user.role) return { error: apiError('forbidden', 'Choose a society first') }
  const role = normalizeRole(session.user.role)
  if (!can(role, permission)) return { error: apiError('forbidden') }
  return { user: { id: session.user.id, name: session.user.name, mobile: session.user.mobile, platform: session.user.platform, societyId, role } }
}
