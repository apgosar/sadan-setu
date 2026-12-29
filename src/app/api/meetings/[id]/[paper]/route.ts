import { route, fail } from '@/lib/route'
import { isMeetingPaper, meetingPdf } from '@/lib/office/meeting-pdf'
import { fileResponse } from '@/lib/pdf/file-response'

/** The notice, the attendance sheet or the minutes as a PDF */
export const GET = route<{ id: string; paper: string }>('view', async ({ db, user, params }) => {
  if (!isMeetingPaper(params.paper)) throw fail('notFound')
  return fileResponse(await meetingPdf(db, user.societyId, params.id, params.paper), `Meeting-${params.paper}.pdf`)
})
