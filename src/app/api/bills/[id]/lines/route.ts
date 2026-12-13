import { route } from '@/lib/route'
import { BillLinesSchema, updateBillLines } from '@/lib/billing/runs'

/** Correct the lines of a draft bill. */
export const PUT = route<{ id: string }>('billing', async ({ db, user, params, body }) => {
  const input = await body(BillLinesSchema)
  await updateBillLines(db, { societyId: user.societyId, userId: user.id }, params.id, input)
  return Response.json({ success: true })
})
