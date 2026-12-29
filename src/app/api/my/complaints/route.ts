import { route } from '@/lib/route'
import { assertMyUnit } from '@/lib/member/access'
import { ComplaintSchema, createComplaint } from '@/lib/member/complaints'
import { hit, rateLimitExceeded } from '@/lib/rate-limit'

/** A member raises a complaint for a unit of their own */
export const POST = route('member', async ({ db, user, body }) => {
  const input = await body(ComplaintSchema)
  await assertMyUnit(db, user.mobile, input.unitId)
  const rl = await hit(`complaint:${user.id}`, 20, 24 * 3600 * 1000)
  if (!rl.ok) return rateLimitExceeded(rl.reset)
  const c = await createComplaint(db, { societyId: user.societyId, userId: user.id }, user.name, input)
  return Response.json({ success: true, data: { id: c.id } }, { status: 201 })
})
