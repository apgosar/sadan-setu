import { route } from '@/lib/route'
import { audit } from '@/lib/audit'
import { BillingSettingsSchema } from '@/lib/billing/settings'

/** The society's billing settings: how often bills are made, days to pay, interest, number prefixes, the bill's note. */
export const PUT = route('billing', async ({ db, user, body }) => {
  const data = await body(BillingSettingsSchema)
  await db.society.update({ where: { id: user.societyId }, data: { ...data, billPrefix: data.billPrefix.toUpperCase(), receiptPrefix: data.receiptPrefix.toUpperCase() } })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'society', entityId: user.societyId, action: 'billing settings changed', newValues: data })
  return Response.json({ success: true })
})
