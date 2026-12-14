import { route } from '@/lib/route'
import { MarketRateSchema, setMarketRate } from '@/lib/redev/proposals'

/** The market rate a sq ft used to value the extra area offered. Blank = the extra area is shown but not valued. */
export const PUT = route('redevelopment', async ({ db, user, body }) => {
  const { marketRate } = await body(MarketRateSchema)
  await setMarketRate(db, { societyId: user.societyId, userId: user.id }, marketRate)
  return Response.json({ success: true })
})
