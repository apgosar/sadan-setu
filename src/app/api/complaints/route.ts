import { route } from '@/lib/route'
import { ComplaintSchema, createComplaint } from '@/lib/member/complaints'

/** A complaint the office writes down for a member */
export const POST = route('office', async ({ db, user, body }) => {
  const c = await createComplaint(db, { societyId: user.societyId, userId: user.id }, `${user.name} (office)`, await body(ComplaintSchema))
  return Response.json({ success: true, data: { id: c.id } }, { status: 201 })
})
