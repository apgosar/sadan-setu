import { route } from '@/lib/route'
import { PaymentStatusSchema, setPaymentStatus } from '@/lib/billing/payments'

/** Mark a cheque as bounced, or a payment as reversed: it stops counting in the unit's dues. */
export const POST = route<{ id: string }>('billing', async ({ db, user, params, body }) => {
  const input = await body(PaymentStatusSchema)
  const payment = await setPaymentStatus(db, { societyId: user.societyId, userId: user.id }, params.id, input)
  return Response.json({ success: true, data: payment })
})
