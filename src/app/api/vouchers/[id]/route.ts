import { route } from '@/lib/route'
import { cancelVoucher, CancelVoucherSchema } from '@/lib/accounts/vouchers'

/** Cancel a voucher: it stays listed with the reason, and leaves the books */
export const PATCH = route<{ id: string }>('accounts', async ({ db, user, params, body }) => {
  await cancelVoucher(db, { societyId: user.societyId, userId: user.id }, params.id, (await body(CancelVoucherSchema)).cancelReason)
  return Response.json({ success: true })
})
