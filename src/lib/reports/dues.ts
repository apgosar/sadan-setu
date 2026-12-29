import type { SocietyDb } from '@/lib/db'
import { billingSettings, unitAccounts } from '@/lib/billing/accounts'
import { isoDay, periodLabel, utcDay, addDays } from '@/lib/billing/periods'
import { PAYMENT_MODES, PAYMENT_STATUS, paymentModeLabel } from '@/lib/status'
import type { ReportContext, ReportDef } from './registry'
import type { ReportColumn } from './table'

/** Reports on bills, money received and dues. */

const GROUP = 'Dues and collection'

/** Units in the order of the building: building, floor, number. */
export async function unitsInOrder(db: SocietyDb) {
  const units = await db.unit.findMany({
    select: {
      id: true, unitNumber: true, floorNumber: true, isActive: true, billingName: true, building: { select: { name: true, sequence: true } },
      owners: { where: { toDate: null }, orderBy: { holderOrder: 'asc' }, select: { name: true } },
    },
  })
  return units
    .sort((a, b) => a.building.sequence - b.building.sequence || a.building.name.localeCompare(b.building.name) || a.floorNumber - b.floorNumber || a.unitNumber.localeCompare(b.unitNumber, undefined, { numeric: true }))
    .map((u) => ({ id: u.id, unitNumber: u.unitNumber, building: u.building.name, isActive: u.isActive, member: u.billingName || u.owners.map((o) => o.name).join(', ') }))
}
export const UNIT_COLUMNS: ReportColumn[] = [{ key: 'unit', label: 'Unit' }, { key: 'member', label: 'Member' }]

const accountsAt = async ({ db, society, to }: ReportContext) => unitAccounts(db, await billingSettings(db, society.id), { asOf: to })
const inPeriod = ({ from, to }: ReportContext) => ({ gte: from, lt: addDays(to, 1) })

async function collection(ctx: ReportContext) {
  const [bills, payments] = await Promise.all([
    ctx.db.bill.findMany({ where: { status: 'ISSUED', billDate: inPeriod(ctx) }, select: { billDate: true, chargesPaise: true, interestPaise: true } }),
    ctx.db.payment.findMany({ where: { status: 'RECORDED', paidOn: inPeriod(ctx) }, select: { paidOn: true, amountPaise: true, mode: true } }),
  ])
  const months: { start: Date; end: Date }[] = []
  for (let m = utcDay(ctx.from.getUTCFullYear(), ctx.from.getUTCMonth()); m <= ctx.to; m = utcDay(m.getUTCFullYear(), m.getUTCMonth() + 1)) months.push({ start: m, end: addDays(utcDay(m.getUTCFullYear(), m.getUTCMonth() + 1), -1) })
  const modes = PAYMENT_MODES.filter((m) => payments.some((p) => p.mode === m.value))
  const within = (d: Date, m: { start: Date; end: Date }) => d >= m.start && d < addDays(m.end, 1)
  const sum = (n: number[]) => n.reduce((s, x) => s + x, 0)
  return {
    columns: [
      { key: 'month', label: 'Month' }, { key: 'charges', label: 'Charges billed', format: 'money', total: true }, { key: 'interest', label: 'Interest billed', format: 'money', total: true },
      { key: 'received', label: 'Received', format: 'money', total: true }, ...modes.map((m) => ({ key: m.value, label: m.label, format: 'money' as const, total: true })),
    ] satisfies ReportColumn[],
    rows: months.map((m) => {
      const b = bills.filter((x) => within(x.billDate, m))
      const p = payments.filter((x) => within(x.paidOn, m))
      return { cells: {
        month: periodLabel(m.start, m.end), charges: sum(b.map((x) => x.chargesPaise)), interest: sum(b.map((x) => x.interestPaise)), received: sum(p.map((x) => x.amountPaise)),
        ...Object.fromEntries(modes.map((mode) => [mode.value, sum(p.filter((x) => x.mode === mode.value).map((x) => x.amountPaise))])),
      } }
    }),
    notes: ['Bounced cheques and reversed payments are not counted. Money received can be for dues of earlier months.'],
  }
}

async function ageing(ctx: ReportContext) {
  const [units, accounts] = await Promise.all([unitsInOrder(ctx.db), accountsAt(ctx)])
  return {
    columns: [
      ...UNIT_COLUMNS, { key: 'notDue', label: 'Not yet due', format: 'money', total: true }, { key: 'upTo30', label: '1 to 30 days', format: 'money', total: true }, { key: 'upTo60', label: '31 to 60 days', format: 'money', total: true },
      { key: 'upTo90', label: '61 to 90 days', format: 'money', total: true }, { key: 'over90', label: 'Over 90 days', format: 'money', total: true }, { key: 'owes', label: 'Owes', format: 'money', total: true },
      { key: 'interest', label: 'Interest not billed yet', format: 'money', total: true },
    ] satisfies ReportColumn[],
    rows: units.flatMap((u) => {
      const a = accounts.get(u.id)
      if (!a || a.balancePaise <= 0) return []
      return [{ href: `/units/${u.id}?tab=ledger`, cells: { unit: u.unitNumber, member: u.member, ...a.ageing, owes: a.balancePaise, interest: a.unbilledInterestPaise } }]
    }),
    notes: ['Days are counted from the due date of each charge. Units that owe nothing are left out.'],
    empty: 'No unit owes anything',
  }
}

async function memberBalances(ctx: ReportContext) {
  const [units, accounts] = await Promise.all([unitsInOrder(ctx.db), accountsAt(ctx)])
  return {
    columns: [
      ...UNIT_COLUMNS, { key: 'opening', label: 'Opening', format: 'money', total: true }, { key: 'billed', label: 'Billed', format: 'money', total: true },
      { key: 'received', label: 'Received', format: 'money', total: true }, { key: 'closing', label: 'Closing', format: 'money', total: true },
    ] satisfies ReportColumn[],
    rows: units.flatMap((u) => {
      const a = accounts.get(u.id)
      if (!a) return []
      // Dues brought forward are always an opening balance, whatever date they were given
      const before = a.entries.filter((e) => e.kind === 'OPENING' || e.date < ctx.from)
      const during = a.entries.filter((e) => e.kind !== 'OPENING' && e.date >= ctx.from)
      const opening = before.reduce((s, e) => s + e.debitPaise - e.creditPaise, 0)
      const billed = during.reduce((s, e) => s + e.debitPaise, 0)
      const received = during.reduce((s, e) => s + e.creditPaise, 0)
      if (!u.isActive && !opening && !billed && !received) return []
      return [{ href: `/units/${u.id}?tab=ledger`, cells: { unit: u.unitNumber, member: u.member, opening, billed, received, closing: opening + billed - received } }]
    }),
    notes: ['A minus figure is money paid in advance.'],
  }
}

async function billRegister(ctx: ReportContext) {
  const bills = await ctx.db.bill.findMany({
    where: { status: 'ISSUED', billDate: inPeriod(ctx) }, orderBy: [{ billDate: 'asc' }, { number: 'asc' }],
    include: { lines: { orderBy: { sequence: 'asc' } }, unit: { select: { unitNumber: true } } },
  })
  const heads = [...new Set(bills.flatMap((b) => b.lines.map((l) => l.name)))]
  return {
    columns: [
      { key: 'number', label: 'Bill no.' }, { key: 'date', label: 'Date', format: 'date' }, ...UNIT_COLUMNS,
      ...heads.map((h, i) => ({ key: `h${i}`, label: h, format: 'money' as const, total: true })),
      { key: 'interest', label: 'Interest', format: 'money', total: true }, { key: 'bill', label: 'This bill', format: 'money', total: true },
      { key: 'arrears', label: 'Arrears', format: 'money' }, { key: 'payable', label: 'Payable', format: 'money' },
    ] satisfies ReportColumn[],
    rows: bills.map((b) => ({ cells: {
      number: b.number, date: isoDay(b.billDate), unit: b.unit.unitNumber, member: b.billedToName ?? '',
      ...Object.fromEntries(heads.map((h, i) => [`h${i}`, b.lines.filter((l) => l.name === h).reduce((s, l) => s + l.amountPaise, 0)])),
      interest: b.interestPaise, bill: b.chargesPaise + b.interestPaise, arrears: b.previousBalancePaise, payable: b.totalDuePaise,
    } })),
    notes: ['Arrears are what the unit owed on the bill date (minus: paid in advance), so they are not added up across bills.'],
    empty: 'No bills were issued in this period',
  }
}

async function headSummary(ctx: ReportContext) {
  const [lines, bills] = await Promise.all([
    ctx.db.billLine.findMany({ where: { bill: { status: 'ISSUED', billDate: inPeriod(ctx) } }, select: { name: true, amountPaise: true, billId: true, sequence: true }, orderBy: { sequence: 'asc' } }),
    ctx.db.bill.findMany({ where: { status: 'ISSUED', billDate: inPeriod(ctx), interestPaise: { gt: 0 } }, select: { interestPaise: true } }),
  ])
  const heads = new Map<string, { bills: Set<string>; amount: number }>()
  for (const l of lines) {
    const h = heads.get(l.name) ?? { bills: new Set<string>(), amount: 0 }
    h.bills.add(l.billId); h.amount += l.amountPaise
    heads.set(l.name, h)
  }
  const rows = [...heads].map(([head, h]) => ({ cells: { head, bills: h.bills.size, amount: h.amount } }))
  if (bills.length > 0) rows.push({ cells: { head: 'Interest on late payment', bills: bills.length, amount: bills.reduce((s, b) => s + b.interestPaise, 0) } })
  return {
    columns: [{ key: 'head', label: 'Charge' }, { key: 'bills', label: 'Bills', format: 'number' }, { key: 'amount', label: 'Billed', format: 'money', total: true }] satisfies ReportColumn[],
    rows, empty: 'No bills were issued in this period',
  }
}

async function paymentRegister(ctx: ReportContext) {
  const payments = await ctx.db.payment.findMany({ where: { paidOn: inPeriod(ctx) }, orderBy: [{ paidOn: 'asc' }, { receiptNo: 'asc' }], include: { unit: { select: { unitNumber: true } }, bankEntry: { select: { entryDate: true } } } })
  return {
    columns: [
      { key: 'date', label: 'Date', format: 'date' }, { key: 'receipt', label: 'Receipt no.' }, { key: 'unit', label: 'Unit' }, { key: 'from', label: 'Received from' }, { key: 'mode', label: 'How' }, { key: 'reference', label: 'Reference' },
      { key: 'amount', label: 'Received', format: 'money', total: true }, { key: 'returned', label: 'Bounced or reversed', format: 'money', total: true }, { key: 'bank', label: 'On bank statement', format: 'date' }, { key: 'status', label: 'Status' },
    ] satisfies ReportColumn[],
    rows: payments.map((p) => ({ cells: {
      date: isoDay(p.paidOn), receipt: p.receiptNo, unit: p.unit.unitNumber, from: p.payerName ?? '', mode: paymentModeLabel(p.mode), reference: p.reference ?? '',
      amount: p.status === 'RECORDED' ? p.amountPaise : null, returned: p.status === 'RECORDED' ? null : p.amountPaise, bank: p.bankEntry ? isoDay(p.bankEntry.entryDate) : null,
      status: PAYMENT_STATUS[p.status]?.label ?? p.status,
    } })),
    empty: 'No payments in this period',
  }
}

export const DUES_REPORTS: readonly ReportDef[] = [
  { key: 'collection', title: 'Collection', about: 'Billed and received each month, by how it was paid', group: GROUP, takes: 'period', permission: 'view', load: collection },
  { key: 'dues-ageing', title: 'Dues by age', about: 'What each unit owes, and how late it is', group: GROUP, takes: 'date', permission: 'view', load: ageing },
  { key: 'member-balances', title: 'Member balances', about: 'Opening balance, billed, received and closing balance of each unit', group: GROUP, takes: 'period', permission: 'view', load: memberBalances },
  { key: 'bill-register', title: 'Bill register', about: 'Every bill issued, with each charge in its own column', group: GROUP, takes: 'period', permission: 'view', load: billRegister },
  { key: 'charges', title: 'Charges billed', about: 'How much was billed under each charge', group: GROUP, takes: 'period', permission: 'view', load: headSummary },
  { key: 'payment-register', title: 'Payment register', about: 'Every payment with its receipt, reference and bank date', group: GROUP, takes: 'period', permission: 'view', load: paymentRegister },
]
