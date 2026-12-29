import { route } from '@/lib/route'
import { AuditPointSchema, createAuditPoint } from '@/lib/accounts/audit-points'

export const POST = route('audit', async ({ db, user, body }) => {
  const p = await createAuditPoint(db, { societyId: user.societyId, userId: user.id }, await body(AuditPointSchema))
  return Response.json({ success: true, data: { id: p.id } }, { status: 201 })
})
