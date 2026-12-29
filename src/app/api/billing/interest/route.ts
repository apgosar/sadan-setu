import { route } from '@/lib/route'
import { InterestTermSchema } from '@/lib/billing/interest'
import { setInterestRate } from '@/lib/billing/rates'

/** Set the interest rate from a date on (the rates before that date stay). */
export const POST = route('billing', async ({ db, user, body }) => {
  const rate = await setInterestRate(db, { societyId: user.societyId, userId: user.id }, await body(InterestTermSchema))
  return Response.json({ success: true, data: rate }, { status: 201 })
})
