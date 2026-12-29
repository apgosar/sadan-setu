import TopNav from '@/components/layout/TopNav'
import BankEntries from '@/components/billing/BankEntries'
import { billingSettings, unitAccounts } from '@/lib/billing/accounts'
import { likelyPayments, modeOf, referenceOf, unlinkedPayments, unlinkedVouchers } from '@/lib/billing/bank'
import { rankUnits, unitNames } from '@/lib/billing/reading'
import { isoDay } from '@/lib/billing/periods'
import { pageContext } from '@/lib/context'
import { unitsInOrder } from '@/lib/reports/dues'

const SHOWN = 300

/** The bank statement matched with the payments recorded here. */
export default async function BankPage() {
  const { db, society } = await pageContext('billing')
  const [open, closed, counts, payments, vouchers, names, units, accounts] = await Promise.all([
    db.bankEntry.findMany({ where: { status: 'UNMATCHED' }, orderBy: { entryDate: 'desc' }, take: SHOWN }),
    db.bankEntry.findMany({ where: { status: { not: 'UNMATCHED' } }, orderBy: { entryDate: 'desc' }, take: SHOWN, include: { payment: { select: { receiptNo: true, unit: { select: { unitNumber: true } } } }, voucher: { select: { number: true, party: true } } } }),
    db.bankEntry.aggregate({ _max: { entryDate: true }, _min: { entryDate: true }, _count: { _all: true } }),
    unlinkedPayments(db),
    unlinkedVouchers(db),
    unitNames(db),
    unitsInOrder(db),
    billingSettings(db, society.id).then((s) => unitAccounts(db, s)),
  ])
  const balances = new Map([...accounts].map(([id, a]) => [id, a.balancePaise]))
  const row = (e: (typeof open)[number]) => ({ id: e.id, date: isoDay(e.entryDate), narration: e.narration, reference: e.reference, amountPaise: Number(e.amountPaise), status: e.status, note: e.note })
  const entries = [
    ...open.map((e) => {
      const amountPaise = Number(e.amountPaise)
      const received = amountPaise > 0
      return {
        ...row(e), matchedWith: null, mode: modeOf(e.narration), foundReference: referenceOf(e),
        payments: received ? likelyPayments({ date: e.entryDate, amountPaise }, payments).slice(0, 5).map((p) => ({ id: p.id, label: `${p.unit.unitNumber} · receipt ${p.receiptNo} · ${isoDay(p.paidOn).split('-').reverse().join('/')}` })) : [],
        vouchers: likelyPayments({ date: e.entryDate, amountPaise }, vouchers).slice(0, 5).map((v) => ({ id: v.id, label: [v.number, v.party].filter(Boolean).join(' · ') })),
        units: received ? rankUnits(names, { payerName: null, amountPaise, text: e.narration }, balances) : [],
      }
    }),
    ...closed.map((e) => ({ ...row(e), matchedWith: e.payment ? `${e.payment.unit.unitNumber}, receipt ${e.payment.receiptNo}` : e.voucher ? [e.voucher.number, e.voucher.party].filter(Boolean).join(', ') : null, mode: 'OTHER' as const, foundReference: null, payments: [], vouchers: [], units: [] })),
  ]
  return (
    <>
      <TopNav title="Bank Statement" subtitle={society.name} />
      <div className="admin-content">
        <BankEntries entries={entries} units={units.map((u) => ({ id: u.id, label: [u.unitNumber, u.member].filter(Boolean).join(' · ') }))}
          loaded={counts._count._all ? { from: isoDay(counts._min.entryDate!), to: isoDay(counts._max.entryDate!), count: counts._count._all } : null}
          books={!!society.booksStartDate} waiting={payments.filter((p) => p.mode !== 'CASH').length} />
      </div>
    </>
  )
}
