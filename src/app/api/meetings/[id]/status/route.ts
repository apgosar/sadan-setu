import { route } from '@/lib/route'
import { actOnMeeting, MeetingActionSchema } from '@/lib/office/meetings'

/** Held, adjourned (answers with the new meeting), cancelled, or opened again */
export const POST = route<{ id: string }>('office', async ({ db, user, params, body }) => {
  const data = await actOnMeeting(db, { societyId: user.societyId, userId: user.id }, params.id, await body(MeetingActionSchema))
  return Response.json({ success: true, data })
})
