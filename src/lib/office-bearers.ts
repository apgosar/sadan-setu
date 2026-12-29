import { z } from 'zod'
import { audit } from '@/lib/audit'
import { prisma, type SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import type { GuardUser } from '@/lib/guard'
import { NewSocietySchema, OfficeBearerSchema, societyCode } from '@/lib/society'

/**
 * Office bearers: a User (one per mobile number, across societies) and their membership of this society.
 * The last Chairman or Secretary cannot be removed, so a society is never left without someone who can manage it.
 */
type Bearer = z.output<typeof OfficeBearerSchema>

const MANAGERS = ['CHAIRMAN', 'SECRETARY']

async function userFor(data: Bearer) {
  const existing = await prisma.user.findUnique({ where: { mobile: data.mobile } })
  if (existing) return existing
  if (data.email && (await prisma.user.findUnique({ where: { email: data.email } }))) throw fail('conflict', 'That email is already used by someone with another mobile number')
  return prisma.user.create({ data: { name: data.name, mobile: data.mobile, email: data.email } })
}

export async function addOfficeBearer(societyId: string, actorId: string, data: Bearer) {
  const user = await userFor(data)
  const already = await prisma.societyMembership.findUnique({ where: { userId_societyId: { userId: user.id, societyId } } })
  if (already && already.role !== 'MEMBER') throw fail('conflict', `${user.name} is already an office bearer of this society`)
  const seat = { role: data.role, designation: data.designation, isActive: data.isActive, fromDate: new Date(), toDate: null }
  // A member who has signed in already has a membership: it becomes the office bearer's
  const membership = already ? await prisma.societyMembership.update({ where: { id: already.id }, data: seat }) : await prisma.societyMembership.create({ data: { userId: user.id, societyId, ...seat } })
  await audit({ societyId, userId: actorId, entityType: 'officeBearer', entityId: membership.id, action: 'created', newValues: { name: data.name, role: data.role } })
  return membership
}

async function assertManagerRemains(db: SocietyDb, membershipId: string, nextRole: string | null, nextActive: boolean) {
  const current = await db.societyMembership.findUnique({ where: { id: membershipId } })
  if (!current || current.role === 'MEMBER') throw fail('notFound', 'Office bearer not found')
  const losingManager = MANAGERS.includes(current.role) && current.isActive && (!nextActive || !nextRole || !MANAGERS.includes(nextRole))
  if (losingManager) {
    const others = await db.societyMembership.count({ where: { id: { not: membershipId }, isActive: true, role: { in: MANAGERS } } })
    if (others === 0) throw fail('conflict', 'The society needs at least one active Chairman or Secretary. Add another first')
  }
  return current
}

export async function updateOfficeBearer(db: SocietyDb, actor: GuardUser, membershipId: string, data: Bearer) {
  const current = await assertManagerRemains(db, membershipId, data.role, data.isActive)
  await prisma.user.update({ where: { id: current.userId }, data: { name: data.name, email: data.email } }).catch((err) => {
    if ((err as { code?: string }).code === 'P2002') throw fail('conflict', 'That email is already used by someone else')
    throw err
  })
  const membership = await db.societyMembership.update({
    where: { id: membershipId },
    data: { role: data.role, designation: data.designation, isActive: data.isActive, toDate: data.isActive ? null : new Date() },
  })
  await audit({ societyId: actor.societyId, userId: actor.id, entityType: 'officeBearer', entityId: membershipId, action: 'updated', oldValues: current, newValues: data })
  return membership
}

export async function removeOfficeBearer(db: SocietyDb, actor: GuardUser, membershipId: string) {
  const current = await assertManagerRemains(db, membershipId, null, false)
  await db.societyMembership.delete({ where: { id: membershipId } })
  await audit({ societyId: actor.societyId, userId: actor.id, entityType: 'officeBearer', entityId: membershipId, action: 'deleted', oldValues: current })
}

export async function createSociety(actorId: string, input: z.output<typeof NewSocietySchema>) {
  let code = societyCode(input.society.name)
  for (let i = 2; await prisma.society.findUnique({ where: { code } }); i++) code = `${societyCode(input.society.name)}${i}`
  const society = await prisma.society.create({ data: { ...input.society, code } })
  await addOfficeBearer(society.id, actorId, input.firstBearer)
  await audit({ societyId: society.id, userId: actorId, entityType: 'society', entityId: society.id, action: 'created', newValues: input.society })
  return society
}

/** Names of the people who did something, by their id; someone whose sign-in is gone is "Someone" */
export async function peopleNames(ids: (string | null)[]): Promise<(id: string | null) => string> {
  const users = await prisma.user.findMany({ where: { id: { in: ids.filter((id): id is string => !!id) } }, select: { id: true, name: true } })
  return (id) => users.find((u) => u.id === id)?.name ?? 'Someone'
}
