import { route } from '@/lib/route'
import { can } from '@/lib/authz'
import { assertMayRead } from '@/lib/member/access'
import { billPdf } from '@/lib/billing/pdf'

/** The bill as a PDF (a member: only their own unit's), shown in the browser (or saved with ?download=1). */
export const GET = route<{ id: string }>('member', async ({ req, db, user, params }) => {
  const bill = await db.bill.findUnique({ where: { id: params.id }, select: { unitId: true, billDate: true, status: true } })
  await assertMayRead(db, user, bill && (bill.status === 'ISSUED' || can(user.role, 'view')) ? { unitId: bill.unitId, dated: bill.billDate } : null)
  const { pdf, fileName } = await billPdf(db, user.societyId, params.id)
  const disposition = req.nextUrl.searchParams.get('download') ? 'attachment' : 'inline'
  return new Response(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `${disposition}; filename="${fileName}"`, 'Cache-Control': 'private, no-store' } })
})
