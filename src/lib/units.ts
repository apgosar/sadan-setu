import { Prisma } from '@prisma/client'
import { audit } from '@/lib/audit'
import type { SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'

/**
 * Deleting units and buildings, and taking a unit out of use. A unit with bills, payments or a share certificate is
 * never deleted, alone or with its building: those are the society's accounts and legal records. It is marked as not in
 * use instead, which stops new bills and leaves its records and account as they are. The database refuses it as well
 * (the foreign keys of those tables), so no other code can lose them.
 */
interface Actor { societyId: string; userId: string }

/** What a unit must not have to be deleted, as a filter on units */
export const KEPT_RECORDS = { OR: [{ bills: { some: {} } }, { payments: { some: {} } }, { certificates: { some: {} } }] } satisfies Prisma.UnitWhereInput

const refusedByDatabase = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003'

export async function deleteUnit(db: SocietyDb, actor: Actor, id: string) {
  const unit = await db.unit.findUnique({ where: { id } })
  if (!unit) throw fail('notFound', 'Unit not found')
  const refusal = fail('conflict', `${unit.unitNumber} has bills, payments or a share certificate, so it cannot be deleted. Mark it as not in use instead`)
  if ((await db.unit.count({ where: { id, ...KEPT_RECORDS } })) > 0) throw refusal
  await db.unit.delete({ where: { id } }).catch((err) => { throw refusedByDatabase(err) ? refusal : err })
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'unit', entityId: id, action: 'deleted', oldValues: unit })
}

/** Takes a unit out of use, or back into use. */
export async function setUnitInUse(db: SocietyDb, actor: Actor, id: string, isActive: boolean) {
  const unit = await db.unit.findUnique({ where: { id } })
  if (!unit) throw fail('notFound', 'Unit not found')
  if (!isActive) {
    const draft = await db.bill.findFirst({ where: { unitId: id, status: 'DRAFT' }, select: { run: { select: { label: true } } } })
    if (draft) throw fail('conflict', `${unit.unitNumber} is on the draft bills for ${draft.run.label}. Issue or delete them first`)
  }
  await db.unit.update({ where: { id }, data: { isActive } })
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'unit', entityId: id, action: isActive ? 'back in use' : 'marked not in use', oldValues: { unitNumber: unit.unitNumber } })
}

export async function deleteBuilding(db: SocietyDb, actor: Actor, id: string) {
  const building = await db.building.findUnique({ where: { id } })
  if (!building) throw fail('notFound', 'Building not found')
  const refusal = fail('conflict', 'This building has units with owners, documents, bills or payments, so it cannot be deleted')
  const withRecords = await db.unit.count({
    where: { buildingId: id, OR: [...KEPT_RECORDS.OR, { owners: { some: {} } }, { rentAgreements: { some: {} } }, { documents: { some: {} } }] },
  })
  if (withRecords > 0) throw refusal
  await db.building.delete({ where: { id } }).catch((err) => { throw refusedByDatabase(err) ? refusal : err })
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'building', entityId: id, action: 'deleted', oldValues: building })
}
