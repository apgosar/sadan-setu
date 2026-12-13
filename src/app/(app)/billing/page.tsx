import TopNav from '@/components/layout/TopNav'
import BillRuns from '@/components/billing/BillRuns'
import { pageContext } from '@/lib/context'
import { can } from '@/lib/authz'
import { isoDay } from '@/lib/billing/periods'
import { suggestedPeriod } from '@/lib/billing/runs'

export default async function BillingPage() {
  const { db, role, society } = await pageContext()
  const [runs, totals, sent, headCount, period] = await Promise.all([
    db.billRun.findMany({ orderBy: { periodStart: 'desc' }, include: { _count: { select: { bills: true } } } }),
    db.bill.groupBy({ by: ['runId'], _sum: { chargesPaise: true, totalDuePaise: true } }),
    db.bill.groupBy({ by: ['runId'], where: { sendStatus: { in: ['SENT', 'SIMULATED'] } }, _count: { _all: true } }),
    db.billHead.count({ where: { isActive: true } }),
    suggestedPeriod(db, society.billingCycle),
  ])
  const sum = new Map(totals.map((t) => [t.runId, t._sum]))
  const sentBy = new Map(sent.map((t) => [t.runId, t._count._all]))
  const rows = runs.map((r) => ({
    id: r.id, label: r.label, status: r.status, billDate: isoDay(r.billDate), dueDate: isoDay(r.dueDate), bills: r._count.bills,
    chargesPaise: sum.get(r.id)?.chargesPaise ?? 0, totalDuePaise: sum.get(r.id)?.totalDuePaise ?? 0, sent: sentBy.get(r.id) ?? 0,
  }))
  return (
    <>
      <TopNav title="Bills" subtitle={society.name} />
      <div className="admin-content">
        <BillRuns rows={rows} canBill={can(role, 'billing')} headCount={headCount} cycle={society.billingCycle} dueDays={society.billDueDays}
          suggested={{ start: isoDay(period.start), label: period.label }} />
      </div>
    </>
  )
}
