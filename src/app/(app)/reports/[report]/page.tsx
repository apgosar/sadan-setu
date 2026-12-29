import { notFound, redirect } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import ReportControls from '@/components/reports/ReportControls'
import ReportTable from '@/components/reports/ReportTable'
import { PageHeader } from '@/components/ui'
import { can } from '@/lib/authz'
import { addDays, financialYear, isoDay, utcDay } from '@/lib/billing/periods'
import { pageContext } from '@/lib/context'
import { loadReport, reportDef, yearStart } from '@/lib/reports/registry'

const ROWS_SHOWN = 500

export default async function ReportPage({ params, searchParams }: { params: Promise<{ report: string }>; searchParams: Promise<{ from?: string; to?: string; account?: string }> }) {
  const { db, role, society } = await pageContext()
  const { report } = await params
  const def = reportDef(report)
  if (!def) notFound()
  if (!can(role, def.permission)) redirect('/reports')
  const query = await searchParams
  if (def.group === 'Accounts' && def.key !== 'audit-points' && !society.booksStartDate) redirect('/accounts')
  const { from, to, table } = await loadReport(report, role, { db, society }, query)
  const start = yearStart(new Date())
  const years = [0, 1, 2, 3].map((back) => {
    const first = utcDay(start.getUTCFullYear() - back, 3)
    return { label: financialYear(first), from: isoDay(first), to: isoDay(addDays(utcDay(first.getUTCFullYear() + 1, 3), -1)) }
  })
  return (
    <>
      <TopNav title={table.title} subtitle={`${society.name} · ${table.period}`} />
      <div className="admin-content">
        <PageHeader subtitle={def.about} />
        <ReportControls key={`${isoDay(from)}${isoDay(to)}`} report={report} takes={def.takes} from={isoDay(from)} to={isoDay(to)} years={years} account={query.account} />
        <ReportTable table={table} limit={ROWS_SHOWN} />
      </div>
    </>
  )
}
