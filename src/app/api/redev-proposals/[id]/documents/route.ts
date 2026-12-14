import { route } from '@/lib/route'
import { saveProposalDocument } from '@/lib/documents'
import { rateLimitExceeded, uploadRateLimit } from '@/lib/rate-limit'

/** Upload a paper of the proposal (the developer's offer letter, drawings). Multipart: file, kind, title. */
export const POST = route<{ id: string }>('redevelopment', async ({ req, db, user, params }) => {
  const rl = await uploadRateLimit(req, user.id)
  if (!rl.ok) return rateLimitExceeded(rl.reset)
  const doc = await saveProposalDocument(db, { societyId: user.societyId, userId: user.id }, params.id, await req.formData())
  return Response.json({ success: true, data: { id: doc.id } }, { status: 201 })
})
