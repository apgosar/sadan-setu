import { route } from '@/lib/route'
import { officeReply, ReplySchema } from '@/lib/member/complaints'

/** The office answers a complaint, or changes its status */
export const POST = route<{ id: string }>('office', async ({ db, user, params, body }) => {
  await officeReply(db, { societyId: user.societyId, userId: user.id }, params.id, user.name, await body(ReplySchema))
  return Response.json({ success: true })
})
