import { route } from '@/lib/route'
import { receiptPdf } from '@/lib/billing/pdf'

/** The receipt as a PDF, shown in the browser (or saved with ?download=1). */
export const GET = route<{ id: string }>('view', async ({ req, db, user, params }) => {
  const { pdf, fileName } = await receiptPdf(db, user.societyId, params.id)
  const disposition = req.nextUrl.searchParams.get('download') ? 'attachment' : 'inline'
  return new Response(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `${disposition}; filename="${fileName}"`, 'Cache-Control': 'private, no-store' } })
})
