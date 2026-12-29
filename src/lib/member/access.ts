import { audit } from '@/lib/audit'
import { can } from '@/lib/authz'
import { prisma, type SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'

/**
 * Members' sign-in. A member is a CURRENT owner whose mobile number is on record, in a society that lets members sign
 * in. That is read from the ownership records each time, so a flat that is sold closes the door by itself. A member
 * reaches only what belongs to their own units: every route a member can call checks it here.
 */

/** The societies where this number is a member who may sign in */
export async function memberSocieties(mobile: string): Promise<string[]> {
  if (!mobile) return []
  const rows = await prisma.ownership.findMany({ where: { mobile, toDate: null, unit: { isActive: true }, society: { isActive: true, memberLoginOn: true } }, distinct: ['societyId'], select: { societyId: true } })
  return rows.map((r) => r.societyId)
}

/** After the code sent to this number was right: a user and a member's seat in each of those societies, when there is none yet. */
export async function enrolMember(mobile: string): Promise<void> {
  const societies = await memberSocieties(mobile)
  if (societies.length === 0) return
  const owner = await prisma.ownership.findFirstOrThrow({ where: { mobile, toDate: null, societyId: { in: societies } }, orderBy: { holderOrder: 'asc' }, select: { name: true } })
  const user = await prisma.user.upsert({ where: { mobile }, update: {}, create: { mobile, name: owner.name } })
  if (!user.isActive) return
  for (const societyId of societies) {
    const seat = await prisma.societyMembership.findUnique({ where: { userId_societyId: { userId: user.id, societyId } } })
    if (seat?.isActive) continue
    // Someone who was an office bearer, and still owns a unit, is a member again
    const row = await prisma.societyMembership.upsert({
      where: { userId_societyId: { userId: user.id, societyId } }, create: { userId: user.id, societyId, role: 'MEMBER', fromDate: new Date() }, update: { role: 'MEMBER', designation: null, isActive: true, toDate: null },
    })
    await audit({ societyId, userId: user.id, entityType: 'memberLogin', entityId: row.id, action: 'signed in for the first time', newValues: { name: owner.name } })
  }
}

export interface MemberUnit { id: string; since: Date | null }
interface Person { mobile: string; role: string }

/** The units this person owns now, and since when (null = not on record) */
export async function memberUnits(db: SocietyDb, mobile: string): Promise<MemberUnit[]> {
  if (!mobile) return []
  const rows = await db.ownership.findMany({ where: { mobile, toDate: null, unit: { isActive: true } }, select: { unitId: true, fromDate: true } })
  return [...new Map(rows.map((r) => [r.unitId, { id: r.unitId, since: r.fromDate }])).values()]
}

/** Office bearers read every unit's papers; a member reads those of their own unit, from the day they owned it */
export async function mayReadUnit(db: SocietyDb, person: Person, unitId: string, dated?: Date): Promise<boolean> {
  if (can(person.role, 'view')) return true
  const unit = (await memberUnits(db, person.mobile)).find((u) => u.id === unitId)
  return !!unit && (!dated || !unit.since || dated >= unit.since)
}
/** The same, refusing as if it were not there, so ids cannot be tried out */
export async function assertMayRead(db: SocietyDb, person: Person, item: { unitId: string; dated?: Date } | null) {
  if (!item || !(await mayReadUnit(db, person, item.unitId, item.dated))) throw fail('notFound')
}

/** Whether a member may open an uploaded paper: one with a notice shown to members, or a photo of their own complaint */
export async function mayReadDocument(db: SocietyDb, person: Person, doc: { entityType: string | null; entityId: string | null }): Promise<boolean> {
  if (can(person.role, 'view')) return true
  if (!doc.entityId) return false
  if (doc.entityType === 'notice') return (await db.notice.count({ where: { id: doc.entityId, ...shownNow() } })) > 0
  if (doc.entityType !== 'complaint') return false
  const c = await db.complaint.findUnique({ where: { id: doc.entityId }, select: { unitId: true, createdAt: true } })
  return !!c && mayReadUnit(db, person, c.unitId, c.createdAt)
}

/** Notices members see today, as a filter */
export const shownNow = (now = new Date()) => ({ status: 'PUBLISHED', OR: [{ showUntil: null }, { showUntil: { gte: new Date(now.toISOString().slice(0, 10)) } }] })

/** For what a person does as a member, office bearers included: the unit must be their own */
export async function assertMyUnit(db: SocietyDb, mobile: string, unitId: string) {
  if (!(await memberUnits(db, mobile)).some((u) => u.id === unitId)) throw fail('invalid', 'Choose a unit of your own')
}
export async function myComplaint(db: SocietyDb, mobile: string, id: string) {
  const c = await db.complaint.findUnique({ where: { id } })
  if (!c || !(await mayReadUnit(db, { mobile, role: 'MEMBER' }, c.unitId, c.createdAt))) throw fail('notFound', 'Complaint not found')
  return c
}
