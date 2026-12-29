import { route } from '@/lib/route'
import { voucherPdf } from '@/lib/accounts/voucher-pdf'
import { fileResponse } from '@/lib/pdf/file-response'
import { reportFileName } from '@/lib/reports/table'

export const GET = route<{ id: string }>('view', async ({ db, user, params }) => {
  const { pdf, number } = await voucherPdf(db, user.societyId, params.id)
  return fileResponse(pdf, reportFileName(number, 'pdf'))
})
