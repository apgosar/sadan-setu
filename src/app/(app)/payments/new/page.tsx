import TopNav from '@/components/layout/TopNav'
import RecordPayment from '@/components/billing/RecordPayment'
import { pageContext } from '@/lib/context'
import { billingSettings, unitAccounts } from '@/lib/billing/accounts'
import { readingConfigured } from '@/lib/billing/reading'
import { unitMobile } from '@/lib/billing/billable'

export default async function NewPaymentPage({ searchParams }: { searchParams: Promise<{ unit?: string }> }) {
  const { db, society } = await pageContext('billing')
  const [sp, units, accounts] = await Promise.all([
    searchParams,
    db.unit.findMany({
      orderBy: [{ building: { sequence: 'asc' } }, { floorNumber: 'asc' }, { unitNumber: 'asc' }],
      select: { id: true, unitNumber: true, billingName: true, billingMobile: true, building: { select: { name: true } }, owners: { where: { toDate: null }, orderBy: { holderOrder: 'asc' }, select: { name: true, mobile: true } } },
    }),
    billingSettings(db, society.id).then((s) => unitAccounts(db, s)),
  ])
  const options = units.map((u) => ({
    id: u.id,
    label: `${u.unitNumber} · ${u.building.name}`,
    name: u.billingName || u.owners.map((o) => o.name).join(', '),
    hasMobile: !!unitMobile(u),
    balancePaise: accounts.get(u.id)?.balancePaise ?? 0,
  }))
  return (
    <>
      <TopNav title="Record payment" subtitle={society.name} />
      <div className="admin-content">
        <RecordPayment units={options} initialUnitId={options.some((o) => o.id === sp.unit) ? sp.unit! : ''} readingAvailable={readingConfigured()} />
      </div>
    </>
  )
}
