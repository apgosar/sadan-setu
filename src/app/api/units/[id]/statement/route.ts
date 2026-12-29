import { route } from '@/lib/route'
import { statementPdf } from '@/lib/reports/statement'
import { fileResponse } from '@/lib/pdf/file-response'
import { reportFileName } from '@/lib/reports/table'

/** The unit's statement of account as a PDF: what a notice to pay, or an application for recovery, encloses */
export const GET = route<{ id: string }>('view', async ({ db, user, params }) => {
  const { pdf, unitNumber } = await statementPdf(db, user.societyId, params.id)
  return fileResponse(pdf, reportFileName(`Statement-${unitNumber}`, 'pdf'))
})
