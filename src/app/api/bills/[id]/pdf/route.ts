import { route } from '@/lib/route'
import { billPdf } from '@/lib/billing/pdf'

/** The bill as a PDF, shown in the browser (or saved with ?download=1). */
export const GET = route<{ id: string }>('view', async ({ req, db, user, params }) => {
  const { pdf, fileName } = await billPdf(db, user.societyId, params.id)
  const disposition = req.nextUrl.searchParams.get('download') ? 'attachment' : 'inline'
  return new Response(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `${disposition}; filename="${fileName}"`, 'Cache-Control': 'private, no-store' } })
})
