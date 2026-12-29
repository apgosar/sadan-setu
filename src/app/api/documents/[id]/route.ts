import { route } from '@/lib/route'
import { apiError } from '@/lib/api-error'
import { can } from '@/lib/authz'
import { ATTACHABLE, isAttachable, readDocument, removeDocument } from '@/lib/documents'

/** The file itself, shown in the browser (inline) or saved (?download=1). */
export const GET = route<{ id: string }>('view', async ({ req, db, params }) => {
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

export const DELETE = route<{ id: string }>('records', async ({ db, user, params }) => {
  // Papers of a proposal, a meeting ... are removed only by those who may change that
  const doc = await db.document.findUnique({ where: { id: params.id }, select: { entityType: true } })
  if (doc && isAttachable(doc.entityType) && !can(user.role, ATTACHABLE[doc.entityType].permission)) return apiError('forbidden')
  await removeDocument(db, { societyId: user.societyId, userId: user.id }, params.id)
  return Response.json({ success: true })
})
