import { route } from '@/lib/route'
import { deleteRun } from '@/lib/billing/runs'

/** Delete a draft run and its bills. */
export const DELETE = route<{ id: string }>('billing', async ({ db, user, params }) => {
  await deleteRun(db, { societyId: user.societyId, userId: user.id }, params.id)
  return Response.json({ success: true })
})
