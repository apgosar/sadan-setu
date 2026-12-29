import TopNav from '@/components/layout/TopNav'
import DuesList from '@/components/billing/DuesList'
import { pageContext } from '@/lib/context'
import { can } from '@/lib/authz'
import { billingSettings, unitAccounts } from '@/lib/billing/accounts'
import { isoDay } from '@/lib/billing/periods'
import { unitMobile } from '@/lib/billing/billable'

export default async function DuesPage() {
  const { db, role, society } = await pageContext()
  const [units, accounts, reminders] = await Promise.all([
    db.unit.findMany({
      select: {
        id: true, unitNumber: true, floorNumber: true, billingName: true, billingMobile: true, building: { select: { name: true, sequence: true } },
        owners: { where: { toDate: null }, orderBy: { holderOrder: 'asc' }, select: { name: true, mobile: true } },
      },
    }),
    billingSettings(db, society.id).then((s) => unitAccounts(db, s)),
    db.paymentReminder.findMany({ orderBy: { createdAt: 'desc' }, distinct: ['unitId'], select: { unitId: true, createdAt: true, status: true } }),
  ])
  const reminded = new Map(reminders.map((r) => [r.unitId, { date: r.createdAt.toISOString(), status: r.status }]))
  const rows = units
    .sort((a, b) => a.building.sequence - b.building.sequence || a.building.name.localeCompare(b.building.name) || a.floorNumber - b.floorNumber || a.unitNumber.localeCompare(b.unitNumber, undefined, { numeric: true }))
    .map((u) => {
      const a = accounts.get(u.id)
      return {
        id: u.id, unitNumber: u.unitNumber, building: u.building.name, name: u.billingName || u.owners.map((o) => o.name).join(', '),
        mobile: unitMobile(u),
        balancePaise: a?.balancePaise ?? 0, overduePaise: a?.overduePaise ?? 0, daysOverdue: a?.daysOverdue ?? 0,
        interestPaise: Math.round(a?.unbilledInterestPaise ?? 0),
        reminder: reminded.get(u.id) ?? null,
        lastPayment: a?.lastPayment ? { date: isoDay(a.lastPayment.date), amountPaise: a.lastPayment.amountPaise } : null,
      }
    })
  return (
    <>
      <TopNav title="Dues" subtitle={society.name} />
      <div className="admin-content">
        <DuesList rows={rows} canBill={can(role, 'billing')} />
      </div>
    </>
  )
}
