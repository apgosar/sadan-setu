import { route } from '@/lib/route'
import { AccountSchema, createAccount } from '@/lib/accounts/manage'

export const POST = route('accounts', async ({ db, user, body }) => {
  const row = await createAccount(db, { societyId: user.societyId, userId: user.id }, await body(AccountSchema))
  return Response.json({ success: true, data: { id: row.id } }, { status: 201 })
})
