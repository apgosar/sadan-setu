import { route, fail } from '@/lib/route'
import { saveAttachedDocument } from '@/lib/documents'
import { myComplaint } from '@/lib/member/access'
import { rateLimitExceeded, uploadRateLimit } from '@/lib/rate-limit'

const MOST = 6

/** A photo of the problem, from the member who complained. Multipart: file */
export const POST = route<{ id: string }>('member', async ({ req, db, user, params }) => {
  await myComplaint(db, user.mobile, params.id)
  const rl = await uploadRateLimit(req, user.id)
  if (!rl.ok) return rateLimitExceeded(rl.reset)
  if ((await db.document.count({ where: { entityType: 'complaint', entityId: params.id } })) >= MOST) throw fail('invalid', `A complaint can have at most ${MOST} photos`)
  const sent = await req.formData()
  const form = new FormData()
  const file = sent.get('file')
  if (file) form.set('file', file)
  form.set('kind', 'PHOTO')
  const doc = await saveAttachedDocument(db, { societyId: user.societyId, userId: user.id }, 'complaint', params.id, form)
  return Response.json({ success: true, data: { id: doc.id } }, { status: 201 })
})
