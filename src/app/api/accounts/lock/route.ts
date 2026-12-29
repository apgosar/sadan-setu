import { route } from '@/lib/route'
import { lockBooks, LockSchema, unlockBooks } from '@/lib/accounts/manage'

/** Lock the books up to a day, once those accounts are audited */
export const POST = route('accounts', async ({ db, user, body }) => {
  await lockBooks(db, { societyId: user.societyId, userId: user.id }, (await body(LockSchema)).lockedTo)
  return Response.json({ success: true })
})

/** Opening an audited year again is for the Chairman and Secretary */
export const DELETE = route('manage', async ({ db, user }) => {
  await unlockBooks(db, { societyId: user.societyId, userId: user.id })
  return Response.json({ success: true })
})
