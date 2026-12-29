import { redirect } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import VoucherForm from '@/components/accounts/VoucherForm'
import { isoDay } from '@/lib/billing/periods'
import { referenceOf } from '@/lib/billing/bank'
import { pageContext } from '@/lib/context'

/** A new voucher. ?entry=<id>: from a line of the bank statement. */
export default async function NewVoucherPage({ searchParams }: { searchParams: Promise<{ entry?: string }> }) {
  const { db, society } = await pageContext('accounts')
  if (!society.booksStartDate) redirect('/accounts')
  const { entry: id } = await searchParams
  const [accounts, entry] = await Promise.all([
    db.account.findMany({ where: { isActive: true }, orderBy: [{ sequence: 'asc' }, { name: 'asc' }], select: { id: true, name: true, type: true, moneyKind: true, systemKey: true } }),
    id ? db.bankEntry.findFirst({ where: { id, status: 'UNMATCHED' } }) : null,
  ])
  if (id && !entry) redirect('/bank')
  return (
    <>
      <TopNav title="New voucher" subtitle={society.name} />
      <div className="admin-content">
        <VoucherForm accounts={accounts.filter((a) => a.systemKey !== 'MEMBERS').map(({ id: aid, name, type, moneyKind }) => ({ id: aid, name, type, moneyKind }))} today={isoDay(new Date())}
          bank={entry && { id: entry.id, date: isoDay(entry.entryDate), amountPaise: Number(entry.amountPaise), narration: entry.narration, reference: referenceOf(entry) ?? '' }} />
      </div>
    </>
  )
}
