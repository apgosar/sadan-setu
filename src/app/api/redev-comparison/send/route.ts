import { route } from '@/lib/route'
import { sendComparison, SendComparisonSchema } from '@/lib/redev/share'

export const maxDuration = 120

/** Send the comparison PDF to the chosen office bearers on WhatsApp. */
export const POST = route('redevelopment', async ({ db, user, body }) => {
  const results = await sendComparison(db, { societyId: user.societyId, userId: user.id }, await body(SendComparisonSchema))
  return Response.json({ success: true, data: { results } })
})
