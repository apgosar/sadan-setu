import { route } from '@/lib/route'
import { ConsentSchema, PercentSchema, recordConsents, setConsentPercent } from '@/lib/redev/consent'

/** Record a vote or a written consent, for one unit or many */
export const POST = route('redevelopment', async ({ db, user, body }) => {
  const units = await recordConsents(db, { societyId: user.societyId, userId: user.id }, await body(ConsentSchema))
  return Response.json({ success: true, data: { units } })
})

/** The percent of all members whose written consent is needed */
export const PUT = route('redevelopment', async ({ db, user, body }) => {
  await setConsentPercent(db, { societyId: user.societyId, userId: user.id }, (await body(PercentSchema)).percent)
  return Response.json({ success: true })
})
