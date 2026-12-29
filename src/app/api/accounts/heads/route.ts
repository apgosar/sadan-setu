import { route } from '@/lib/route'
import { HeadAccountSchema, setHeadAccount } from '@/lib/accounts/manage'

/** Which account a bill head's charges go to */
export const PUT = route('accounts', async ({ db, user, body }) => {
  await setHeadAccount(db, { societyId: user.societyId, userId: user.id }, await body(HeadAccountSchema))
  return Response.json({ success: true })
})
