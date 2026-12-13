import { route } from '@/lib/route'
import { sendBill } from '@/lib/billing/send'

/** Send one issued bill on WhatsApp now. */
export const POST = route<{ id: string }>('billing', async ({ db, user, params }) => {
  const status = await sendBill(db, user.societyId, params.id, user.id)
  return Response.json({ success: true, data: { status } })
})
