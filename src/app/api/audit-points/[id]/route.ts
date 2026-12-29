import { can } from '@/lib/authz'
import { route } from '@/lib/route'
import { actOnAuditPoint, AuditPointActionSchema } from '@/lib/accounts/audit-points'

/** Answer a point, close it, or open it again */
export const PATCH = route<{ id: string }>('audit', async ({ db, user, params, body }) => {
  await actOnAuditPoint(db, { societyId: user.societyId, userId: user.id }, params.id, await body(AuditPointActionSchema), can(user.role, 'accounts'))
  return Response.json({ success: true })
})
