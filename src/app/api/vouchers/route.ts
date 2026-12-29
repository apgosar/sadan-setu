import { route } from '@/lib/route'
import { createVoucher, VoucherSchema } from '@/lib/accounts/vouchers'

export const POST = route('accounts', async ({ db, user, body }) => {
  const v = await createVoucher(db, { societyId: user.societyId, userId: user.id }, await body(VoucherSchema))
  return Response.json({ success: true, data: { id: v.id, number: v.number } }, { status: 201 })
})
