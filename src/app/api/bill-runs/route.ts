import { route } from '@/lib/route'
import { createRun, NewRunSchema } from '@/lib/billing/runs'

/** Make the draft bills of a period for every unit. */
export const POST = route('billing', async ({ db, user, body }) => {
  const input = await body(NewRunSchema)
  const run = await createRun(db, { societyId: user.societyId, userId: user.id }, input)
  return Response.json({ success: true, data: run }, { status: 201 })
})
