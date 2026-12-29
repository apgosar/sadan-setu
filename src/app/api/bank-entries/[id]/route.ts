import { route } from '@/lib/route'
import { BankEntryActionSchema, updateBankEntry } from '@/lib/billing/bank'

/** Match a bank entry with a payment, set it aside, or undo that. */
export const PATCH = route<{ id: string }>('billing', async ({ db, user, params, body }) => {
  await updateBankEntry(db, { societyId: user.societyId, userId: user.id }, params.id, await body(BankEntryActionSchema))
  return Response.json({ success: true })
})
