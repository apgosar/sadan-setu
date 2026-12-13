import { route } from '@/lib/route'
import { sendReceipt } from '@/lib/billing/send'

/** Send the receipt of a payment on WhatsApp. */
export const POST = route<{ id: string }>('billing', async ({ db, user, params }) => {
  const status = await sendReceipt(db, user.societyId, params.id, user.id)
  return Response.json({ success: true, data: { status } })
})
