import { prisma } from '@/lib/db'
import { memberSocieties } from '@/lib/member/access'
import type { Role } from '@/lib/roles'
import { seatRole } from '@/lib/session-token'

/** The society someone lands in after signing in: the one they used last, else their first. */
export async function defaultSeat(user: { id: string; mobile: string; isPlatformAdmin: boolean; lastSocietyId: string | null }): Promise<{ societyId: string; role: Role } | null> {
  const owned = await memberSocieties(user.mobile)
  const memberships = (await prisma.societyMembership.findMany({
    where: { userId: user.id, isActive: true, society: { isActive: true } },
    orderBy: { createdAt: 'asc' },
    select: { societyId: true, role: true },
  })).filter((m) => m.role !== 'MEMBER' || owned.includes(m.societyId))
  const pick = memberships.find((m) => m.societyId === user.lastSocietyId) ?? memberships[0]
  if (pick) return { societyId: pick.societyId, role: seatRole(user, pick.role)! }
  if (user.isPlatformAdmin) {
    const society = await prisma.society.findFirst({ where: user.lastSocietyId ? { id: user.lastSocietyId } : { isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true } })
    return society ? { societyId: society.id, role: 'PLATFORM' } : null
  }
  return null
}
