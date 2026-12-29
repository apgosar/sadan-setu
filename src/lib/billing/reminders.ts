import { z } from 'zod'
import { audit } from '@/lib/audit'
import { prisma, societyDb, type SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { formatDate, formatMoney } from '@/lib/format'
import { logger } from '@/lib/logger'
import { hit } from '@/lib/rate-limit'
import { PAYMENT_REMINDER_TEMPLATE, sendWhatsApp } from '@/lib/whatsapp'
import { requireTemplate } from '@/lib/whatsapp-pdf'
import { billingSettings, unitAccounts, type UnitAccount } from './accounts'
import { unitMobile } from './billable'
import { addDays, isoDay } from './periods'

/**
 * Reminders of unpaid dues on WhatsApp: sent by a person from the Dues page, or by the daily job for a society that has
 * turned that on. Each one is kept (PaymentReminder), so the Dues page shows the last one and nobody is reminded twice
 * in a few days.
 */

/** A person cannot remind the same unit again within this many days by accident */
export const REMIND_AGAIN_DAYS = 2

export const ReminderSchema = z.object({
  unitIds: z.array(z.string().min(1)).min(1, 'Choose the units to remind').max(1000, 'Send at most 1,000 reminders at a time'),
})

/** What a reminder asks for: what is past its due date, or all that is owed when nothing is late yet */
export const reminderAmount = (a: Pick<UnitAccount, 'overduePaise' | 'balancePaise'>) => (a.overduePaise > 0 ? Math.min(a.overduePaise, a.balancePaise) : a.balancePaise)

/** Makes the reminders to send, for the units that owe and were not reminded in the last `gapDays` (less half a day, so a job that runs a minute early does not skip a day). */
async function queue(db: SocietyDb, societyId: string, accounts: UnitAccount[], opts: { gapDays: number; automatic: boolean; userId?: string }) {
  const owing = accounts.filter((a) => a.balancePaise > 0)
  const [recent, units] = await Promise.all([
    db.paymentReminder.findMany({ where: { unitId: { in: owing.map((a) => a.unitId) }, status: { in: ['QUEUED', 'SENT', 'SIMULATED'] }, createdAt: { gt: addDays(new Date(), 0.5 - opts.gapDays) } }, select: { unitId: true } }),
    db.unit.findMany({ where: { id: { in: owing.map((a) => a.unitId) }, isActive: true }, select: { id: true, billingMobile: true, owners: { where: { toDate: null }, orderBy: { holderOrder: 'asc' }, select: { mobile: true } } } }),
  ])
  const reminded = new Set(recent.map((r) => r.unitId))
  const mobiles = new Map(units.map((u) => [u.id, unitMobile(u)]))
  const due = owing.filter((a) => mobiles.has(a.unitId) && !reminded.has(a.unitId))
  const ids: string[] = []
  let noMobile = 0
  for (const a of due) {
    const mobile = mobiles.get(a.unitId) ?? null
    if (!mobile) { noMobile += 1; if (opts.automatic) continue }
    const row = await db.paymentReminder.create({
      data: { societyId, unitId: a.unitId, amountPaise: reminderAmount(a), mobile, status: mobile ? 'QUEUED' : 'NO_MOBILE', automatic: opts.automatic, createdById: opts.userId ?? null },
    })
    if (mobile) ids.push(row.id)
  }
  return { ids, noMobile, skipped: owing.filter((a) => reminded.has(a.unitId)).length }
}

/** Reminders a person asked for. Returns what will go out; `sendReminders` then sends them after the response. */
export async function queueReminders(db: SocietyDb, actor: { societyId: string; userId: string }, unitIds: string[]) {
  requireTemplate(PAYMENT_REMINDER_TEMPLATE)
  const accounts = await unitAccounts(db, await billingSettings(db, actor.societyId), { unitIds })
  const result = await queue(db, actor.societyId, [...accounts.values()], { gapDays: REMIND_AGAIN_DAYS, automatic: false, userId: actor.userId })
  if (result.ids.length === 0) {
    if (result.noMobile > 0) throw fail('invalid', 'These units have no mobile number. Add one on the unit page first')
    if (result.skipped > 0) throw fail('invalid', `Already reminded in the last ${REMIND_AGAIN_DAYS} days`)
    throw fail('invalid', 'These units owe nothing')
  }
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'reminder', entityId: result.ids[0], action: 'sent on WhatsApp', newValues: { units: result.ids.length } })
  return result
}

/** Sends queued reminders one after another; each keeps its own outcome. */
export async function sendReminders(db: SocietyDb, societyId: string, ids: string[]) {
  const society = await db.society.findUniqueOrThrow({ where: { id: societyId }, select: { name: true } })
  const today = formatDate(new Date())
  let sent = 0
  for (const id of ids) {
    // Claimed first, so a second run of the job at the same moment cannot send it again
    const { count } = await db.paymentReminder.updateMany({ where: { id, status: 'QUEUED' }, data: { status: 'SENT', sentAt: new Date() } })
    if (count === 0) continue
    const r = await db.paymentReminder.findUniqueOrThrow({ where: { id }, include: { unit: { select: { unitNumber: true } } } })
    try {
      const result = await sendWhatsApp({
        to: r.mobile!, templateName: PAYMENT_REMINDER_TEMPLATE, message: `Dues reminder for ${r.unit.unitNumber}`,
        templateBodyParams: [society.name, formatMoney(r.amountPaise / 100), r.unit.unitNumber, today],
      })
      if (result.status === 'simulated') await db.paymentReminder.update({ where: { id }, data: { status: 'SIMULATED' } })
      sent += 1
    } catch (err) {
      logger.warn({ reminderId: id, err: err instanceof Error ? err.message : 'unknown' }, 'Reminder not sent on WhatsApp')
      await db.paymentReminder.update({ where: { id }, data: { status: 'FAILED', sentAt: null } })
    }
  }
  return sent
}

/**
 * The daily job (/api/cron/daily): every society that turned reminders on, its units whose oldest dues are late by the
 * days it chose and that were not reminded within its gap. One society's failure does not stop the others.
 */
export async function runAutomaticReminders(now = new Date()) {
  const societies = await prisma.society.findMany({ where: { isActive: true, autoReminders: true }, select: { id: true, reminderAfterDays: true, reminderEveryDays: true } })
  let sent = 0
  for (const s of societies) {
    // A scheduler that calls twice on one day sends nothing the second time
    if (!(await hit(`cron:reminders:${s.id}:${isoDay(now)}`, 1, 24 * 3600 * 1000)).ok) continue
    try {
      requireTemplate(PAYMENT_REMINDER_TEMPLATE)
      const db = societyDb(s.id)
      const accounts = [...(await unitAccounts(db, await billingSettings(db, s.id), { asOf: now })).values()].filter((a) => a.overduePaise > 0 && a.daysOverdue >= s.reminderAfterDays)
      const { ids } = await queue(db, s.id, accounts, { gapDays: s.reminderEveryDays, automatic: true })
      if (ids.length === 0) continue
      sent += await sendReminders(db, s.id, ids)
      await audit({ societyId: s.id, entityType: 'reminder', entityId: ids[0], action: 'sent on WhatsApp', newValues: { units: ids.length } })
    } catch (err) {
      logger.error({ err, societyId: s.id }, 'Automatic reminders failed')
    }
  }
  return { societies: societies.length, sent }
}
