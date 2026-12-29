import type { z } from 'zod'
import { audit } from '@/lib/audit'
import type { SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { MAX_RATE, type InterestTermSchema } from './interest'
import { dayOf } from './periods'

/**
 * Adding and removing the society's interest rates. Interest up to the last issued bills is already on them, so
 * nothing that changes those days is allowed: a rate can start only after them.
 */
interface Actor { societyId: string; userId: string }

/** The date up to which interest is already on issued bills (null when no bill has been issued). */
export async function interestBilledTo(db: SocietyDb): Promise<Date | null> {
  const last = await db.billRun.findFirst({ where: { status: 'ISSUED' }, orderBy: { billDate: 'desc' }, select: { billDate: true } })
  return last?.billDate ?? null
}

export async function assertNotBilled(db: SocietyDb, date: Date) {
  const billedTo = await interestBilledTo(db)
  if (billedTo && dayOf(date) <= dayOf(billedTo)) throw fail('conflict', `Interest up to ${formatDate(billedTo)} is already on issued bills. Choose a later date`)
}

export async function setInterestRate(db: SocietyDb, actor: Actor, input: z.output<typeof InterestTermSchema>) {
  const society = await db.society.findUniqueOrThrow({ where: { id: actor.societyId }, select: { interestCapFrom: true } })
  if (input.ratePercent > MAX_RATE && input.fromDate >= dayOf(society.interestCapFrom)) {
    throw fail('invalid', `From ${formatDate(society.interestCapFrom)} interest cannot be more than ${MAX_RATE}% a year (Maharashtra Rules of June 2026)`)
  }
  await assertNotBilled(db, input.fromDate)
  // Entered again for the same date, it replaces the rate typed there before
  const old = await db.interestRate.findFirst({ where: { fromDate: input.fromDate } })
  const rate = old
    ? await db.interestRate.update({ where: { id: old.id }, data: input })
    : await db.interestRate.create({ data: { ...input, societyId: actor.societyId } })
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'interestRate', entityId: rate.id, action: old ? 'updated' : 'created', oldValues: old, newValues: input })
  return rate
}

export async function removeInterestRate(db: SocietyDb, actor: Actor, id: string) {
  const old = await db.interestRate.findUnique({ where: { id } })
  if (!old) throw fail('notFound', 'That interest rate was not found')
  await assertNotBilled(db, old.fromDate)
  await db.interestRate.delete({ where: { id } })
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'interestRate', entityId: id, action: 'deleted', oldValues: old })
}
