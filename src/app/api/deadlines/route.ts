import { route } from '@/lib/route'
import { createDeadline, DeadlineSchema } from '@/lib/office/deadlines'

export const POST = route('office', async ({ db, user, body }) => {
  const row = await createDeadline(db, { societyId: user.societyId, userId: user.id }, await body(DeadlineSchema))
  return Response.json({ success: true, data: { id: row.id } }, { status: 201 })
})
