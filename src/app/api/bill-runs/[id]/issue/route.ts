import { route } from '@/lib/route'
import { issueRun } from '@/lib/billing/runs'

/** Number the draft bills and make them count in the units' dues. */
export const POST = route<{ id: string }>('billing', async ({ db, user, params }) => {
  const issued = await issueRun(db, { societyId: user.societyId, userId: user.id }, params.id)
  return Response.json({ success: true, data: { issued } })
})
