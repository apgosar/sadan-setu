import { redirect } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import VoucherList from '@/components/accounts/VoucherList'
import { can } from '@/lib/authz'
import { isoDay } from '@/lib/billing/periods'
import { pageContext } from '@/lib/context'

const LIMIT = 500

export default async function VouchersPage() {
  const { db, role, society } = await pageContext()
  if (!society.booksStartDate) redirect('/accounts')
  const [vouchers, papers] = await Promise.all([
    db.voucher.findMany({ orderBy: [{ voucherDate: 'desc' }, { createdAt: 'desc' }], take: LIMIT, include: { lines: { orderBy: { sequence: 'asc' }, include: { account: { select: { name: true, moneyKind: true } } } } } }),
    db.document.groupBy({ by: ['entityId'], where: { entityType: 'voucher' }, _count: { _all: true } }),
  ])
  const count = new Map(papers.map((p) => [p.entityId, p._count._all]))
  return (
    <>
      <TopNav title="Vouchers" subtitle={society.name} />
      <div className="admin-content">
        <VoucherList canEdit={can(role, 'accounts')} limit={LIMIT} vouchers={vouchers.map((v) => ({
          id: v.id, number: v.number, kind: v.kind, date: isoDay(v.voucherDate), party: v.party, narration: v.narration, status: v.status, papers: count.get(v.id) ?? 0,
          accounts: v.lines.filter((l) => v.kind === 'CONTRA' || !l.account.moneyKind).map((l) => l.account.name).join(', '),
          // What went through the bank or cash; an adjustment has only its two sides
          amountPaise: v.kind === 'PAYMENT' || v.kind === 'RECEIPT' ? Math.abs(v.lines.filter((l) => l.account.moneyKind).reduce((s, l) => s + Number(l.amountPaise), 0)) : v.lines.reduce((s, l) => s + Math.max(0, Number(l.amountPaise)), 0),
        }))} />
      </div>
    </>
  )
}
