import { z } from 'zod'
import { audit } from '@/lib/audit'
import type { SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { needed, optText, type Actor } from '@/lib/fields'

/** What the auditor asks, the committee's answer, and the auditor closing it. */

export const AuditPointSchema = z.object({ year: z.string().regex(/^\d\d-\d\d$/, 'Choose the year'), title: needed('Say what the point is', 200), details: optText(4000) })
export const AuditPointActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('reply'), reply: needed('Write the answer', 4000) }),
  z.object({ action: z.literal('close') }),
  z.object({ action: z.literal('reopen') }),
])

export async function createAuditPoint(db: SocietyDb, actor: Actor, input: z.infer<typeof AuditPointSchema>) {
  const row = await db.auditPoint.create({ data: { ...input, societyId: actor.societyId, raisedById: actor.userId } })
  await audit({ ...actor, entityType: 'auditPoint', entityId: row.id, action: 'created', newValues: input })
  return row
}

/** `canReply`: whoever keeps the accounts answers; the auditor raises and closes */
export async function actOnAuditPoint(db: SocietyDb, actor: Actor, id: string, input: z.infer<typeof AuditPointActionSchema>, canReply: boolean) {
  const p = await db.auditPoint.findUnique({ where: { id } })
  if (!p) throw fail('notFound', 'Audit point not found')
  if (input.action === 'reply') {
    if (!canReply) throw fail('forbidden')
    if (p.status === 'CLOSED') throw fail('conflict', 'This point is closed. Open it again first')
    await db.auditPoint.update({ where: { id }, data: { reply: input.reply, repliedById: actor.userId, repliedAt: new Date(), status: 'ANSWERED' } })
  } else if (input.action === 'close') {
    if (p.status === 'CLOSED') throw fail('conflict', 'This point is already closed')
    await db.auditPoint.update({ where: { id }, data: { status: 'CLOSED', closedAt: new Date() } })
  } else {
    if (p.status !== 'CLOSED') throw fail('conflict', 'This point is still open')
    await db.auditPoint.update({ where: { id }, data: { status: p.reply ? 'ANSWERED' : 'OPEN', closedAt: null } })
  }
  await audit({ ...actor, entityType: 'auditPoint', entityId: id, action: { reply: 'answered', close: 'closed', reopen: 'opened again' }[input.action], newValues: { title: p.title, ...(input.action === 'reply' ? { reply: input.reply } : {}) } })
}
