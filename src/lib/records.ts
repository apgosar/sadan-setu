import { fail } from '@/lib/errors'
import { audit } from '@/lib/audit'
import type { SocietyDb } from '@/lib/db'
import { RECORD_KINDS, recordSchema, type RecordKindName } from '@/lib/record-kinds'
import { rentStatus } from '@/lib/status'

/**
 * Creating, changing and deleting the records kept under a unit, for every kind in lib/record-kinds.ts. The checks a
 * kind needs beyond its fields (a parking slot allotted twice, a vehicle on a slot of another society) are here.
 * Every change is written to the audit log.
 */

interface Actor { societyId: string; userId: string }

// The scoped client's delegates share one shape for what is used here; Prisma's per-model types do not unify.
type Delegate = {
  findUnique(args: unknown): Promise<Record<string, unknown> | null>
  create(args: unknown): Promise<Record<string, unknown>>
  update(args: unknown): Promise<Record<string, unknown>>
  delete(args: unknown): Promise<Record<string, unknown>>
}
const delegate = (db: SocietyDb, kind: RecordKindName) => (db as unknown as Record<string, Delegate>)[RECORD_KINDS[kind].model]

/** One record of a kind, through the society-scoped client (null when it is not this society's). */
export const findRecord = (db: SocietyDb, kind: RecordKindName, id: string) => delegate(db, kind).findUnique({ where: { id } })

export function parseRecord(kind: RecordKindName, body: unknown) {
  const parsed = recordSchema(kind).safeParse(body)
  if (!parsed.success) throw fail('invalid', parsed.error.issues[0]?.message)
  return parsed.data as Record<string, unknown>
}

async function checkSlot(db: SocietyDb, kind: RecordKindName, data: Record<string, unknown>, unitId: string, recordId?: string) {
  const slotId = data.slotId as string | null
  if (!slotId) return
  const slot = await db.parkingSlot.findUnique({ where: { id: slotId } })
  if (!slot) throw fail('invalid', 'Choose a parking slot of this society')
  if (kind === 'allotment' && !data.toDate) {
    const taken = await db.parkingAllotment.findFirst({
      where: { slotId, toDate: null, ...(recordId ? { id: { not: recordId } } : {}) },
      include: { unit: { select: { unitNumber: true, id: true } } },
    })
    if (taken && taken.unitId !== unitId) throw fail('conflict', `Slot ${slot.code} is already allotted to ${taken.unit.unitNumber}`)
    if (taken) throw fail('conflict', `Slot ${slot.code} is already allotted to this unit`)
  }
}

/** A current rent agreement marks the unit as tenanted, so the building view and the bills follow without a second step. */
async function followOccupancy(db: SocietyDb, kind: RecordKindName, unitId: string, data: Record<string, unknown>) {
  if (kind !== 'rent' || data.endedOn) return
  const status = rentStatus({ endDate: data.endDate as Date })
  if (status === 'ACTIVE' || status === 'EXPIRING') await db.unit.update({ where: { id: unitId }, data: { occupancy: 'TENANTED' } })
}

export async function createRecord(db: SocietyDb, actor: Actor, kind: RecordKindName, unitId: string, body: unknown) {
  const unit = await db.unit.findUnique({ where: { id: unitId }, select: { id: true } })
  if (!unit) throw fail('notFound', 'Unit not found')
  const data = parseRecord(kind, body)
  await checkSlot(db, kind, data, unitId)
  const record = await delegate(db, kind).create({ data: { ...data, unitId, societyId: actor.societyId } })
  await followOccupancy(db, kind, unitId, data)
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: kind, entityId: String(record.id), action: 'created', newValues: { ...data, unitId } })
  return record
}

export async function updateRecord(db: SocietyDb, actor: Actor, kind: RecordKindName, recordId: string, body: unknown) {
  const existing = await delegate(db, kind).findUnique({ where: { id: recordId } })
  if (!existing) throw fail('notFound', `That ${RECORD_KINDS[kind].singular} was not found`)
  const data = parseRecord(kind, body)
  // The names on a share certificate change only through a recorded transfer (lib/share-transfer.ts), which keeps the history
  if (kind === 'certificate' && JSON.stringify(data.holderNames) !== JSON.stringify(existing.holderNames)) {
    throw fail('invalid', 'To change the names on the certificate, record a transfer')
  }
  await checkSlot(db, kind, data, String(existing.unitId), recordId)
  const record = await delegate(db, kind).update({ where: { id: recordId }, data })
  await followOccupancy(db, kind, String(existing.unitId), data)
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: kind, entityId: recordId, action: 'updated', oldValues: existing, newValues: data })
  return record
}

export async function deleteRecord(db: SocietyDb, actor: Actor, kind: RecordKindName, recordId: string) {
  const existing = await delegate(db, kind).findUnique({ where: { id: recordId } })
  if (!existing) throw fail('notFound', `That ${RECORD_KINDS[kind].singular} was not found`)
  // Deleting a certificate would take its transfer history with it
  if (kind === 'certificate' && (await db.shareTransfer.count({ where: { certificateId: recordId } })) > 0) {
    throw fail('conflict', 'This certificate has a transfer history, so it cannot be deleted. Set its status to Cancelled instead')
  }
  await delegate(db, kind).delete({ where: { id: recordId } })
  // Its scans stay with the unit, under Documents
  await db.document.updateMany({ where: { entityType: kind, entityId: recordId }, data: { entityType: null, entityId: null } })
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: kind, entityId: recordId, action: 'deleted', oldValues: existing })
}
