import { route } from '@/lib/route'
import { recalculateRun } from '@/lib/billing/runs'

/** Work the draft bills out again from the bill heads, the units and their accounts. */
export const POST = route<{ id: string }>('billing', async ({ db, user, params }) => {
  await recalculateRun(db, { societyId: user.societyId, userId: user.id }, params.id)
  return Response.json({ success: true })
})
