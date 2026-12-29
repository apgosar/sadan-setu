import { route } from '@/lib/route'
import { audit } from '@/lib/audit'
import { dayOf } from '@/lib/billing/periods'
import { assertNotBilled } from '@/lib/billing/rates'
import { BillingSettingsSchema } from '@/lib/billing/settings'

/** The society's billing settings: how often bills are made, days to pay, the interest limit's date, number prefixes, the bill's note. */
export const PUT = route('billing', async ({ db, user, body }) => {
  const input = await body(BillingSettingsSchema)
  const data = { ...input, billPrefix: input.billPrefix.toUpperCase(), receiptPrefix: input.receiptPrefix.toUpperCase() }
  const old = await db.society.findUniqueOrThrow({
    where: { id: user.societyId },
    select: { billingCycle: true, billDueDays: true, interestCapFrom: true, billPrefix: true, receiptPrefix: true, roundBills: true, billNote: true, openingBalanceDate: true, autoReminders: true, reminderAfterDays: true, reminderEveryDays: true },
  })
  // Moving the limit's date changes the interest of the days between the two dates
  const [from, to] = [dayOf(old.interestCapFrom), data.interestCapFrom]
  if (+from !== +to) await assertNotBilled(db, from < to ? from : to)
  await db.society.update({ where: { id: user.societyId }, data })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'society', entityId: user.societyId, action: 'billing settings changed', oldValues: old, newValues: data })
  return Response.json({ success: true })
})
