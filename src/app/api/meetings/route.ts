import { route } from '@/lib/route'
import { createMeeting, NewMeetingSchema } from '@/lib/office/meetings'

export const POST = route('office', async ({ db, user, body }) => {
  const meeting = await createMeeting(db, { societyId: user.societyId, userId: user.id }, await body(NewMeetingSchema))
  return Response.json({ success: true, data: { id: meeting.id } }, { status: 201 })
})
