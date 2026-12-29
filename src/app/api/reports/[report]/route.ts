import { route, fail } from '@/lib/route'
import { fileResponse } from '@/lib/pdf/file-response'
import { loadReport } from '@/lib/reports/registry'
import { reportsToExcel } from '@/lib/reports/excel'
import { reportPdf } from '@/lib/reports/pdf'
import { reportFileName } from '@/lib/reports/table'

export const maxDuration = 120

/** A report as a file: ?format=xlsx|pdf&from=…&to=… (each report checks its own permission) */
export const GET = route<{ report: string }>('view', async ({ req, db, user, params }) => {
  const q = req.nextUrl.searchParams
  const society = await db.society.findUnique({ where: { id: user.societyId } })
  if (!society) throw fail('notFound', 'Society not found')
  const { table } = await loadReport(params.report, user.role, { db, society }, { from: q.get('from'), to: q.get('to'), account: q.get('account') })
  const pdf = q.get('format') === 'pdf'
  const file = pdf ? await reportPdf(society, table) : await reportsToExcel(society.name, [table])
  return fileResponse(file, reportFileName(`${society.code}-${table.title}`, pdf ? 'pdf' : 'xlsx'))
})
