import { notFound } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import RunDetail from '@/components/billing/RunDetail'
import { pageContext } from '@/lib/context'
import { can } from '@/lib/authz'
import { isoDay } from '@/lib/billing/periods'
import { whatsappConfigured } from '@/lib/whatsapp'
import { unitMobile } from '@/lib/billing/billable'

export default async function BillRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { db, role, society } = await pageContext()
  const run = await db.billRun.findUnique({ where: { id } })
  if (!run) notFound()
  const [bills, heads] = await Promise.all([
    db.bill.findMany({
      where: { runId: id },
      include: { lines: { orderBy: { sequence: 'asc' } }, unit: { select: { id: true, unitNumber: true, floorNumber: true, billingMobile: true, owners: { where: { toDate: null }, select: { mobile: true } }, building: { select: { name: true, sequence: true } } } } },
    }),
    db.billHead.findMany({ where: { isActive: true }, orderBy: [{ sequence: 'asc' }, { createdAt: 'asc' }], select: { id: true, name: true, method: true } }),
  ])
  const rows = bills
    .sort((a, b) => (a.number && b.number ? a.number.localeCompare(b.number) : a.unit.building.sequence - b.unit.building.sequence || a.unit.building.name.localeCompare(b.unit.building.name) || a.unit.floorNumber - b.unit.floorNumber || a.unit.unitNumber.localeCompare(b.unit.unitNumber, undefined, { numeric: true })))
    .map((b) => ({
      id: b.id, number: b.number, status: b.status, unitId: b.unit.id, unitNumber: b.unit.unitNumber, building: b.unit.building.name,
      billedToName: b.billedToName, billedToMobile: b.billedToMobile ?? unitMobile(b.unit), chargesPaise: b.chargesPaise, interestPaise: b.interestPaise,
      previousBalancePaise: b.previousBalancePaise, totalDuePaise: b.totalDuePaise, sendStatus: b.sendStatus,
      lines: b.lines.map((l) => ({ headId: l.headId, name: l.name, amountPaise: l.amountPaise, basis: l.basis })),
    }))
  return (
    <>
      <TopNav title={`Bills for ${run.label}`} subtitle={society.name} />
      <div className="admin-content">
        <RunDetail
          run={{ id: run.id, label: run.label, status: run.status, billDate: isoDay(run.billDate), dueDate: isoDay(run.dueDate) }}
          bills={rows} heads={heads} canBill={can(role, 'billing')} whatsappLive={whatsappConfigured()}
        />
      </div>
    </>
  )
}
