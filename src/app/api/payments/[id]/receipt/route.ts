import { route } from '@/lib/route'
import { assertMayRead } from '@/lib/member/access'
import { receiptPdf } from '@/lib/billing/pdf'

/** The receipt as a PDF (a member: only their own unit's), shown in the browser (or saved with ?download=1). */
export const GET = route<{ id: string }>('member', async ({ req, db, user, params }) => {
  const payment = await db.payment.findUnique({ where: { id: params.id }, select: { unitId: true, paidOn: true } })
  await assertMayRead(db, user, payment && { unitId: payment.unitId, dated: payment.paidOn })
  const { pdf, fileName } = await receiptPdf(db, user.societyId, params.id)
  const disposition = req.nextUrl.searchParams.get('download') ? 'attachment' : 'inline'
  return new Response(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `${disposition}; filename="${fileName}"`, 'Cache-Control': 'private, no-store' } })
})
