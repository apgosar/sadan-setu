import { z } from 'zod'
import { audit } from '@/lib/audit'
import { transaction, type SocietyDb } from '@/lib/db'
import { refuseIfPapers } from '@/lib/documents'
import { fail } from '@/lib/errors'
import { needed, optDay, type Actor } from '@/lib/fields'
import { logger } from '@/lib/logger'
import { unitMobile } from '@/lib/billing/billable'
import { sendWhatsApp, SOCIETY_NOTICE_TEMPLATE } from '@/lib/whatsapp'
import { requireTemplate } from '@/lib/whatsapp-pdf'

/** Notices to members: a draft, then published on the members' page and, when chosen, told to every unit on WhatsApp. */

/** The title goes into the WhatsApp message, which takes one line */
export const NoticeSchema = z.object({ title: needed('Enter the title', 120).transform((t) => t.replace(/\s+/g, ' ')), body: needed('Write the notice', 6000), showUntil: optDay('Enter a valid date') })
export const NoticeActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('publish'), whatsapp: z.boolean().default(false) }),
  z.object({ action: z.literal('withdraw') }),
])

const log = (actor: Actor, id: string, action: string, newValues: unknown, oldValues?: unknown) => audit({ ...actor, entityType: 'notice', entityId: id, action, newValues, oldValues })
async function draft(db: SocietyDb, id: string) {
  const n = await db.notice.findUnique({ where: { id } })
  if (!n) throw fail('notFound', 'Notice not found')
  if (n.status !== 'DRAFT') throw fail('conflict', 'This notice is already published. Withdraw it and write a new one')
  return n
}

export async function createNotice(db: SocietyDb, actor: Actor, input: z.infer<typeof NoticeSchema>) {
  const n = await db.notice.create({ data: { ...input, societyId: actor.societyId, createdById: actor.userId } })
  await log(actor, n.id, 'created', input)
  return n
}
export async function updateNotice(db: SocietyDb, actor: Actor, id: string, input: z.infer<typeof NoticeSchema>) {
  const old = await draft(db, id)
  await db.notice.update({ where: { id }, data: input })
  await log(actor, id, 'updated', input, { title: old.title, body: old.body, showUntil: old.showUntil })
}
export async function deleteNotice(db: SocietyDb, actor: Actor, id: string) {
  const old = await draft(db, id)
  await refuseIfPapers(db, 'notice', id)
  await db.notice.delete({ where: { id } })
  await log(actor, id, 'deleted', undefined, { title: old.title })
}

/** Publishes, and makes the WhatsApp messages to send: one for each unit in use. `sendNotice` then sends them. */
export async function publishNotice(db: SocietyDb, actor: Actor, id: string, whatsapp: boolean) {
  const n = await draft(db, id)
  if (whatsapp) requireTemplate(SOCIETY_NOTICE_TEMPLATE)
  const units = whatsapp ? await db.unit.findMany({ where: { isActive: true }, select: { id: true, billingMobile: true, owners: { where: { toDate: null }, orderBy: { holderOrder: 'asc' }, select: { mobile: true } } } }) : []
  // Someone with two flats is told once
  const told = new Set<string>()
  const rows = units.flatMap((u) => {
    const mobile = unitMobile(u)
    if (mobile && told.has(mobile)) return []
    if (mobile) told.add(mobile)
    return [{ societyId: actor.societyId, noticeId: id, unitId: u.id, mobile, status: mobile ? 'QUEUED' : 'NO_MOBILE' }]
  })
  await transaction(db, async (tx) => {
    const { count } = await tx.notice.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'PUBLISHED', publishedAt: new Date() } })
    if (!count) throw fail('conflict', 'This notice is already published')
    if (rows.length) await tx.noticeDelivery.createMany({ data: rows })
  })
  await log(actor, id, 'published', { title: n.title, whatsapp })
  return { queued: told.size, noMobile: rows.filter((r) => !r.mobile).length }
}

export async function withdrawNotice(db: SocietyDb, actor: Actor, id: string) {
  const { count } = await db.notice.updateMany({ where: { id, status: 'PUBLISHED' }, data: { status: 'WITHDRAWN' } })
  if (!count) throw fail('conflict', 'Only a published notice can be withdrawn')
  await log(actor, id, 'withdrawn', undefined)
}

/** Sends what is queued, one after another; each keeps its own outcome. */
export async function sendNotice(db: SocietyDb, societyId: string, noticeId: string) {
  const [society, notice, queued] = await Promise.all([
    db.society.findUniqueOrThrow({ where: { id: societyId }, select: { name: true } }), db.notice.findUniqueOrThrow({ where: { id: noticeId }, select: { title: true } }), db.noticeDelivery.findMany({ where: { noticeId, status: 'QUEUED' }, select: { id: true, mobile: true } }),
  ])
  for (const d of queued) {
    // Claimed first, so it cannot go out twice
    const { count } = await db.noticeDelivery.updateMany({ where: { id: d.id, status: 'QUEUED' }, data: { status: 'SENT', sentAt: new Date() } })
    if (!count) continue
    try {
      const r = await sendWhatsApp({ to: d.mobile!, templateName: SOCIETY_NOTICE_TEMPLATE, message: `Notice: ${notice.title}`, templateBodyParams: [society.name, notice.title.replace(/[.\s]+$/, '')] })
      if (r.status === 'simulated') await db.noticeDelivery.update({ where: { id: d.id }, data: { status: 'SIMULATED' } })
    } catch (err) {
      logger.warn({ deliveryId: d.id, err: err instanceof Error ? err.message : 'unknown' }, 'Notice not sent on WhatsApp')
      await db.noticeDelivery.update({ where: { id: d.id }, data: { status: 'FAILED', sentAt: null } })
    }
  }
}
