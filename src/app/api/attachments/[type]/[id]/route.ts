import { route, fail } from '@/lib/route'
import { can } from '@/lib/authz'
import { ATTACHABLE, isAttachable, saveAttachedDocument } from '@/lib/documents'
import { rateLimitExceeded, uploadRateLimit } from '@/lib/rate-limit'

/** Upload a paper of a proposal, a meeting, a letter ... (ATTACHABLE says who may). Multipart: file, kind, title. */
export const POST = route<{ type: string; id: string }>('view', async ({ req, db, user, params }) => {
  if (!isAttachable(params.type)) throw fail('notFound')
  if (!can(user.role, ATTACHABLE[params.type].permission)) throw fail('forbidden')
  const rl = await uploadRateLimit(req, user.id)
  if (!rl.ok) return rateLimitExceeded(rl.reset)
  const doc = await saveAttachedDocument(db, { societyId: user.societyId, userId: user.id }, params.type, params.id, await req.formData())
  return Response.json({ success: true, data: { id: doc.id } }, { status: 201 })
})
