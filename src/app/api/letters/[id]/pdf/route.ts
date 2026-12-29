import { route } from '@/lib/route'
import { letterPdf } from '@/lib/office/letters'
import { fileResponse } from '@/lib/pdf/file-response'
import { reportFileName } from '@/lib/reports/table'

export const GET = route<{ id: string }>('view', async ({ db, user, params }) => {
  const { pdf, letter } = await letterPdf(db, user.societyId, params.id)
  return fileResponse(pdf, reportFileName(letter.number ?? 'Letter-draft', 'pdf'))
})
