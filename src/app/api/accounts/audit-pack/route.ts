import { route, fail } from '@/lib/route'
import { fileResponse } from '@/lib/pdf/file-response'
import { AUDIT_PACK } from '@/lib/reports/accounts'
import { reportsToExcel } from '@/lib/reports/excel'
import { loadReport } from '@/lib/reports/registry'
import { reportFileName } from '@/lib/reports/table'

export const maxDuration = 300

/** Everything the auditor needs for a period in one Excel file, a sheet for each statement and register: ?from=…&to=… */
export const GET = route('view', async ({ req, db, user }) => {
  const q = req.nextUrl.searchParams
  const society = await db.society.findUniqueOrThrow({ where: { id: user.societyId } })
  if (!society.booksStartDate) throw fail('conflict', 'Set up the accounts first, on the Accounts page')
  const tables = []
  for (const key of AUDIT_PACK) tables.push((await loadReport(key, user.role, { db, society }, { from: q.get('from'), to: q.get('to') })).table)
  return fileResponse(await reportsToExcel(society.name, tables), reportFileName(`${society.code}-Audit-${q.get('from') ?? ''}-${q.get('to') ?? ''}`, 'xlsx'))
})
