import { route } from '@/lib/route'
import { actOnDeadline, DeadlineActionSchema, DeadlineSchema, deleteDeadline, updateDeadline } from '@/lib/office/deadlines'

export const PUT = route<{ id: string }>('office', async ({ db, user, params, body }) => {
  await updateDeadline(db, { societyId: user.societyId, userId: user.id }, params.id, await body(DeadlineSchema))
  return Response.json({ success: true })
})

/** Mark it done (a repeating one brings the next), or undo that */
export const PATCH = route<{ id: string }>('office', async ({ db, user, params, body }) => {
  await actOnDeadline(db, { societyId: user.societyId, userId: user.id }, params.id, await body(DeadlineActionSchema))
  return Response.json({ success: true })
})

export const DELETE = route<{ id: string }>('office', async ({ db, user, params }) => {
  await deleteDeadline(db, { societyId: user.societyId, userId: user.id }, params.id)
  return Response.json({ success: true })
})
