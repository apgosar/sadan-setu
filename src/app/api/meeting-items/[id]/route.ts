import { route } from '@/lib/route'
import { deleteItem, MeetingItemSchema, updateItem } from '@/lib/office/meetings'

export const PUT = route<{ id: string }>('office', async ({ db, user, params, body }) => {
  await updateItem(db, { societyId: user.societyId, userId: user.id }, params.id, await body(MeetingItemSchema))
  return Response.json({ success: true })
})

export const DELETE = route<{ id: string }>('office', async ({ db, user, params }) => {
  await deleteItem(db, { societyId: user.societyId, userId: user.id }, params.id)
  return Response.json({ success: true })
})
