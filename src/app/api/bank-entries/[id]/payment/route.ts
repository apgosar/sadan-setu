import { route, fail } from '@/lib/route'
import { PaymentSchema, recordPayment } from '@/lib/billing/payments'

/** Record the payment a bank entry shows, matched with it. The amount and the date are the bank's. */
export const POST = route<{ id: string }>('billing', async ({ db, user, params, body }) => {
  const input = await body(PaymentSchema)
  const entry = await db.bankEntry.findUnique({ where: { id: params.id } })
  if (!entry || entry.amountPaise <= BigInt(0)) throw fail('notFound', 'Bank entry not found')
  if (BigInt(input.amount) !== entry.amountPaise) throw fail('invalid', 'The amount must be the one on the bank statement')
  const payment = await recordPayment(db, { societyId: user.societyId, userId: user.id }, input, entry.id)
  return Response.json({ success: true, data: { id: payment.id, receiptNo: payment.receiptNo } }, { status: 201 })
})
