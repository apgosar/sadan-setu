import TopNav from '@/components/layout/TopNav'
import BillingSetup from '@/components/billing/BillingSetup'
import { pageContext } from '@/lib/context'
import { previewUnits } from '@/lib/billing/billable'
import { isoDay } from '@/lib/billing/periods'
import { plain } from '@/lib/plain'

export default async function BillingSettingsPage() {
  const { db, society } = await pageContext('billing')
  const [heads, units] = await Promise.all([
    db.billHead.findMany({ orderBy: [{ sequence: 'asc' }, { createdAt: 'asc' }] }),
    previewUnits(db),
  ])
  const settings = {
    billingCycle: society.billingCycle, billDueDays: society.billDueDays, interestRatePercent: society.interestRatePercent,
    interestGraceDays: society.interestGraceDays, billPrefix: society.billPrefix, receiptPrefix: society.receiptPrefix,
    roundBills: society.roundBills, billNote: society.billNote ?? '', openingBalanceDate: society.openingBalanceDate ? isoDay(society.openingBalanceDate) : '',
  }
  return (
    <>
      <TopNav title="Bill heads and settings" subtitle={society.name} />
      <div className="admin-content">
        <BillingSetup heads={plain(heads).map((h) => ({ ...h, rates: (h.rates as Record<string, number> | null) ?? null }))} units={units} settings={settings} />
      </div>
    </>
  )
}
