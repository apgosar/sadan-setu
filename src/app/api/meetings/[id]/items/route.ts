import { route } from '@/lib/route'
import { addItem, ItemOrderSchema, MeetingItemSchema, orderItems } from '@/lib/office/meetings'

export const POST = route<{ id: string }>('office', async ({ db, user, params, body }) => {
  const item = await addItem(db, { societyId: user.societyId, userId: user.id }, params.id, await body(MeetingItemSchema))
  return Response.json({ success: true, data: { id: item.id } }, { status: 201 })
})

/** The agenda in a new order */
export const PUT = route<{ id: string }>('office', async ({ db, user, params, body }) => {
  const { ids } = await body(ItemOrderSchema)
  await orderItems(db, { societyId: user.societyId, userId: user.id }, params.id, ids)
  return Response.json({ success: true })
})
