import { route } from '@/lib/route'
import { myComplaint } from '@/lib/member/access'
import { MemberReplySchema, memberReply } from '@/lib/member/complaints'
import { hit, rateLimitExceeded } from '@/lib/rate-limit'

/** A member writes on a complaint of their own unit, or says it is not solved */
export const POST = route<{ id: string }>('member', async ({ db, user, params, body }) => {
  await myComplaint(db, user.mobile, params.id)
  const rl = await hit(`complaint-reply:${user.id}`, 60, 24 * 3600 * 1000)
  if (!rl.ok) return rateLimitExceeded(rl.reset)
  await memberReply(db, { societyId: user.societyId, userId: user.id }, params.id, user.name, await body(MemberReplySchema))
  return Response.json({ success: true })
})
