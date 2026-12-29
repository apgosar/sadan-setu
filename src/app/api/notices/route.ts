import { route } from '@/lib/route'
import { createNotice, NoticeSchema } from '@/lib/member/notices'

export const POST = route('office', async ({ db, user, body }) => {
  const n = await createNotice(db, { societyId: user.societyId, userId: user.id }, await body(NoticeSchema))
  return Response.json({ success: true, data: { id: n.id } }, { status: 201 })
})
