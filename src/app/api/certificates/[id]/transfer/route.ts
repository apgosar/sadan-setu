import { route } from '@/lib/route'
import { recordTransfer, TransferSchema } from '@/lib/share-transfer'

/** Change the names on a share certificate (Chairman or Secretary). */
export const POST = route<{ id: string }>('transfers', async ({ db, user, params, body }) => {
  const input = await body(TransferSchema)
  const transfer = await recordTransfer(db, { societyId: user.societyId, userId: user.id }, params.id, input)
  return Response.json({ success: true, data: transfer }, { status: 201 })
})
