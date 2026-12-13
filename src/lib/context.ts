import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { can, FALLBACK_PATH, type Permission } from '@/lib/authz'
import { prisma, societyDb } from '@/lib/db'
import { normalizeRole } from '@/lib/roles'

/**
 * What a server page needs: the signed-in person, their society and role, and the society-scoped database.
 * Sends them to sign in, to pick a society, or to the dashboard when the page is not for their role.
 */
export async function pageContext(permission: Permission = 'view') {
  const session = await auth()
  if (!session?.user) redirect('/login')
  const { societyId } = session.user
  if (!societyId || !session.user.role) redirect('/select-society')
  const role = normalizeRole(session.user.role)
  if (!can(role, permission)) redirect(FALLBACK_PATH)
  const society = await prisma.society.findUnique({ where: { id: societyId } })
  if (!society) redirect('/select-society')
  return { user: session.user, role, societyId, society, db: societyDb(societyId) }
}

/** For pages outside a society (choosing one, the platform pages). */
export async function sessionUser() {
  const session = await auth()
  if (!session?.user) redirect('/login')
  return session.user
}
