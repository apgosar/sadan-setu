import { route } from '@/lib/route'
import { apiError } from '@/lib/api-error'
import { can } from '@/lib/authz'
import { mayReadDocument } from '@/lib/member/access'
import { ATTACHABLE, isAttachable, readDocument, removeDocument } from '@/lib/documents'

/** The file itself, shown in the browser (inline) or saved (?download=1). */
export const GET = route<{ id: string }>('member', async ({ req, db, user, params }) => {
  const found = await db.document.findUnique({ where: { id: params.id }, select: { entityType: true, entityId: true } })
  if (!found || !(await mayReadDocument(db, user, found))) return apiError('notFound', 'Document not found')
  const { doc, buffer } = await readDocument(db, params.id)
  const disposition = req.nextUrl.searchParams.get('download') ? 'attachment' : 'inline'
  return new Response(new Uint8Array(buffer), {
    headers: {
      'Content-Type': doc.mimeType,
      'Content-Disposition': `${disposition}; filename="${encodeURIComponent(doc.fileName)}"`,
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    },
  })
})

export const DELETE = route<{ id: string }>('view', async ({ db, user, params }) => {
  // Papers of a proposal, a meeting ... are removed only by those who may change that
  const doc = await db.document.findUnique({ where: { id: params.id }, select: { entityType: true } })
  if (!can(user.role, isAttachable(doc?.entityType) ? ATTACHABLE[doc.entityType].permission : 'records')) return apiError('forbidden')
  await removeDocument(db, { societyId: user.societyId, userId: user.id }, params.id)
  return Response.json({ success: true })
})
