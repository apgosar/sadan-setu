import { z } from 'zod'
import { audit } from '@/lib/audit'
import { dayOf, financialYear } from '@/lib/billing/periods'
import { transaction, type SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { needed, oneOf, optText, type Actor } from '@/lib/fields'
import { formatSerial, nextNumber } from '@/lib/numbering'
import { COMPLAINT_KINDS, COMPLAINT_STATUS } from '@/lib/status'

/** Complaints and requests: raised by a member (or written down by the office for them), worked on, and answered. */

export const ComplaintSchema = z.object({ unitId: needed('Choose the unit'), category: oneOf(COMPLAINT_KINDS.map((k) => k.value), 'Choose what it is about'), subject: needed('Say what is wrong in a few words', 140), details: optText(3000) })
export const ReplySchema = z.object({ text: optText(2000), status: z.preprocess((v) => v || null, oneOf(Object.keys(COMPLAINT_STATUS), 'Choose the status').nullable()) }).refine((r) => r.text || r.status, { message: 'Write a reply, or change the status' })
/** A member can write, and say that it is not solved; the office decides the rest */
export const MemberReplySchema = z.object({ text: needed('Write your message', 2000), notSolved: z.boolean().default(false) })

export const isOpen = (status: string) => status === 'OPEN' || status === 'IN_PROGRESS'

export async function createComplaint(db: SocietyDb, actor: Actor, raisedBy: string, input: z.infer<typeof ComplaintSchema>) {
  const unit = await db.unit.findUnique({ where: { id: input.unitId }, select: { unitNumber: true } })
  if (!unit) throw fail('invalid', 'Choose a unit of this society')
  const fy = financialYear(dayOf(new Date()))
  const row = await transaction(db, async (tx) => tx.complaint.create({ data: { ...input, societyId: actor.societyId, raisedById: actor.userId, raisedBy, number: formatSerial(`C/${fy}`, await nextNumber(tx, actor.societyId, `complaint:${fy}`), 4, '/') } }))
  await audit({ ...actor, entityType: 'complaint', entityId: row.id, action: 'created', newValues: { number: row.number, unit: unit.unitNumber, subject: input.subject } })
  return row
}

async function add(db: SocietyDb, actor: Actor, id: string, by: string, update: { text: string | null; status: string | null; fromOffice: boolean }) {
  const c = await db.complaint.findUnique({ where: { id } })
  if (!c) throw fail('notFound', 'Complaint not found')
  const status = update.status && update.status !== c.status ? update.status : null
  if (!status && !update.text) throw fail('invalid', 'It already has that status. Write a reply, or choose another')
  await transaction(db, async (tx) => {
    await tx.complaintUpdate.create({ data: { societyId: actor.societyId, complaintId: id, by, byId: actor.userId, fromOffice: update.fromOffice, text: update.text, status } })
    await tx.complaint.update({ where: { id }, data: status ? { status, closedAt: isOpen(status) ? null : new Date() } : { updatedAt: new Date() } })
  })
  await audit({ ...actor, entityType: 'complaint', entityId: id, action: update.text ? 'answered' : 'updated', oldValues: { status: c.status }, newValues: { number: c.number, status: status ?? c.status, reply: update.text } })
}

export const officeReply = (db: SocietyDb, actor: Actor, id: string, by: string, input: z.infer<typeof ReplySchema>) => add(db, actor, id, by, { ...input, fromOffice: true })

export async function memberReply(db: SocietyDb, actor: Actor, id: string, by: string, input: z.infer<typeof MemberReplySchema>) {
  const c = await db.complaint.findUniqueOrThrow({ where: { id }, select: { status: true } })
  if (!isOpen(c.status) && !input.notSolved) throw fail('conflict', 'This complaint is closed. Say that it is not solved, or raise a new one')
  await add(db, actor, id, by, { text: input.text, status: isOpen(c.status) ? null : 'OPEN', fromOffice: false })
}

/** For the dashboard */
export const openComplaints = (db: SocietyDb) => db.complaint.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS'] } } })
