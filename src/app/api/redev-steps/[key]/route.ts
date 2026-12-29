import { route } from '@/lib/route'
import { saveStep, StepSchema } from '@/lib/redev/consent'

/** Where the society is on one legal step: to do by a date, done, or not needed */
export const PUT = route<{ key: string }>('redevelopment', async ({ db, user, params, body }) => {
  await saveStep(db, { societyId: user.societyId, userId: user.id }, params.key, await body(StepSchema))
  return Response.json({ success: true })
})
