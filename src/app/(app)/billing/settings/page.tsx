import TopNav from '@/components/layout/TopNav'
import BillingSetup from '@/components/billing/BillingSetup'
import { pageContext } from '@/lib/context'
import { previewUnits } from '@/lib/billing/billable'
import { interestTerms } from '@/lib/billing/accounts'
import { isoDay } from '@/lib/billing/periods'
import { interestBilledTo } from '@/lib/billing/rates'
import { plain } from '@/lib/plain'

export default async function BillingSettingsPage() {
  const { db, society } = await pageContext('billing')
  const [heads, units, rates, billedTo] = await Promise.all([
    db.billHead.findMany({ orderBy: [{ sequence: 'asc' }, { createdAt: 'asc' }] }),
    previewUnits(db),
    interestTerms(db),
    interestBilledTo(db),
  ])
  const settings = {
    billingCycle: society.billingCycle, billDueDays: society.billDueDays, interestCapFrom: isoDay(society.interestCapFrom),
    billPrefix: society.billPrefix, receiptPrefix: society.receiptPrefix,
    roundBills: society.roundBills, billNote: society.billNote ?? '', autoReminders: society.autoReminders, reminderAfterDays: society.reminderAfterDays, reminderEveryDays: society.reminderEveryDays, openingBalanceDate: society.openingBalanceDate ? isoDay(society.openingBalanceDate) : '',
  }
  return (
    <>
      <TopNav title="Bill heads and settings" subtitle={society.name} />
      <div className="admin-content">
        <BillingSetup heads={plain(heads).map((h) => ({ ...h, rates: (h.rates as Record<string, number> | null) ?? null }))} units={units} settings={settings}
          rates={rates.map((r) => ({ ...r, fromDate: isoDay(r.fromDate) }))} billedTo={billedTo ? isoDay(billedTo) : null} />
      </div>
    </>
  )
}
