import { route } from '@/lib/route'
import { AccountSchema, deleteAccount, updateAccount } from '@/lib/accounts/manage'

export const PUT = route<{ id: string }>('accounts', async ({ db, user, params, body }) => {
  await updateAccount(db, { societyId: user.societyId, userId: user.id }, params.id, await body(AccountSchema))
  return Response.json({ success: true })
})

export const DELETE = route<{ id: string }>('accounts', async ({ db, user, params }) => {
  await deleteAccount(db, { societyId: user.societyId, userId: user.id }, params.id)
  return Response.json({ success: true })
})
