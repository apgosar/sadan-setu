import { route } from '@/lib/route'
import { PaymentSchema, recordPayment } from '@/lib/billing/payments'
import { paymentsRateLimit, rateLimitExceeded } from '@/lib/rate-limit'

/** Record money received from a unit; it gets the next receipt number. */
export const POST = route('billing', async ({ req, db, user, body }) => {
  const rl = await paymentsRateLimit(req, user.id)
  if (!rl.ok) return rateLimitExceeded(rl.reset)
  const input = await body(PaymentSchema)
  const payment = await recordPayment(db, { societyId: user.societyId, userId: user.id }, input)
  return Response.json({ success: true, data: payment }, { status: 201 })
})
