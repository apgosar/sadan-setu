import { route } from '@/lib/route'
import { removeInterestRate } from '@/lib/billing/rates'

/** Remove a rate that no issued bill has used yet. */
export const DELETE = route<{ id: string }>('billing', async ({ db, user, params }) => {
  await removeInterestRate(db, { societyId: user.societyId, userId: user.id }, params.id)
  return Response.json({ success: true })
})
