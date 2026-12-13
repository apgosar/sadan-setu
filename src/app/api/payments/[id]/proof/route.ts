import { route, fail } from '@/lib/route'
import { downloadFile } from '@/lib/storage'

/** The photo the payment was recorded from. */
export const GET = route<{ id: string }>('view', async ({ db, params }) => {
  const payment = await db.payment.findUnique({ where: { id: params.id }, select: { proofKey: true, proofMimeType: true } })
  if (!payment?.proofKey) throw fail('notFound', 'No photo was kept with this payment')
  const buffer = await downloadFile(payment.proofKey)
  return new Response(new Uint8Array(buffer), {
    headers: { 'Content-Type': payment.proofMimeType ?? 'application/octet-stream', 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff' },
  })
})
