import { route } from '@/lib/route'
import { deleteMeeting, MeetingSchema, updateMeeting } from '@/lib/office/meetings'

export const PUT = route<{ id: string }>('office', async ({ db, user, params, body }) => {
  await updateMeeting(db, { societyId: user.societyId, userId: user.id }, params.id, await body(MeetingSchema))
  return Response.json({ success: true })
})

export const DELETE = route<{ id: string }>('office', async ({ db, user, params }) => {
  await deleteMeeting(db, { societyId: user.societyId, userId: user.id }, params.id)
  return Response.json({ success: true })
})
