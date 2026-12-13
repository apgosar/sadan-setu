import { route } from '@/lib/route'
import { saveDocument } from '@/lib/documents'
import { rateLimitExceeded, uploadRateLimit } from '@/lib/rate-limit'

/** Upload a scan or photo of a document for a unit (multipart: file, kind, title, optional entityType/entityId). */
export const POST = route<{ id: string }>('records', async ({ req, db, user, params }) => {
  const rl = await uploadRateLimit(req, user.id)
  if (!rl.ok) return rateLimitExceeded(rl.reset)
  const doc = await saveDocument(db, { societyId: user.societyId, userId: user.id }, params.id, await req.formData())
  return Response.json({ success: true, data: doc }, { status: 201 })
})
