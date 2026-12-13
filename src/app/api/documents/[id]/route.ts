import { route } from '@/lib/route'
import { readDocument, removeDocument } from '@/lib/documents'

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
  await removeDocument(db, { societyId: user.societyId, userId: user.id }, params.id)
  return Response.json({ success: true })
})
