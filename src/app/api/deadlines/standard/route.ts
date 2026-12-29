import { route } from '@/lib/route'
import { addStandardDeadlines, StandardDeadlinesSchema } from '@/lib/office/deadlines'

/** Add the chosen ones of the standard list */
export const POST = route('office', async ({ db, user, body }) => {
  const { items } = await body(StandardDeadlinesSchema)
  const added = await addStandardDeadlines(db, { societyId: user.societyId, userId: user.id }, items)
  return Response.json({ success: true, data: { added } }, { status: 201 })
})
