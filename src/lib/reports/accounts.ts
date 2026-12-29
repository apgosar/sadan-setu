import { ACCOUNT_TYPE_NAMES, isLasting } from '@/lib/accounts/chart'
import { balancesAt, booksOrFail, movement, surplusOf, yearStart, type BookAccount, type Books } from '@/lib/accounts/books'
import { addDays, isoDay } from '@/lib/billing/periods'
import { fail } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { AUDIT_POINT_STATUS, VOUCHER_STATUS, voucherKindLabel } from '@/lib/status'
import type { ReportContext, ReportDef } from './registry'
import type { ReportColumn, ReportRow } from './table'

/** The society's accounts as reports, all worked out from the books (lib/accounts/books.ts). */

const GROUP = 'Accounts'
const money = (key: string, label: string, total = false): ReportColumn => ({ key, label, format: 'money', total })
const load = (ctx: ReportContext) => booksOrFail(ctx.db, ctx.society.id)
const nameOf = (b: Books) => { const m = new Map(b.accounts.map((a) => [a.id, a.name])); return (id: string) => m.get(id) ?? '' }
const within = (d: Date, from: Date, to: Date) => d >= from && d < addDays(to, 1)
const sum = (list: number[]) => list.reduce((s, n) => s + n, 0)

/** What the reader must know before trusting the figures */
function warnings(b: Books, from?: Date): string[] {
  const out: string[] = []
  if (b.differencePaise) out.push('The opening balances do not agree: debits and credits differ. Put the opening balances of the accounts right on the Accounts page.')
  if (from && from < b.start) out.push(`The books start on ${formatDate(b.start)}. Nothing before that is counted.`)
  return out
}
/** "5,000.00 Dr": which side a balance stands on */
const side = (paise: number) => (paise === 0 ? '' : paise > 0 ? 'Dr' : 'Cr')

async function trialBalance(ctx: ReportContext) {
  const b = await load(ctx)
  const at = balancesAt(b, ctx.to)
  const rows: ReportRow[] = b.accounts.flatMap((a) => {
    const v = at.get(a.id) ?? 0
    return v ? [{ href: `/reports/ledger?account=${a.id}&from=${isoDay(yearStart(ctx.to))}&to=${isoDay(ctx.to)}`, cells: { account: a.name, type: ACCOUNT_TYPE_NAMES[a.type], debit: v > 0 ? v : null, credit: v < 0 ? -v : null } }] : []
  })
  if (b.differencePaise) rows.push({ cells: { account: 'Difference in opening balances', type: '', debit: b.differencePaise < 0 ? -b.differencePaise : null, credit: b.differencePaise > 0 ? b.differencePaise : null } })
  return { columns: [{ key: 'account', label: 'Account' }, { key: 'type', label: 'Kind' }, money('debit', 'Debit', true), money('credit', 'Credit', true)], rows, notes: ['Income and expenses are of the year from 1 April; what earlier years left over is in the income and expenditure account.', ...warnings(b, ctx.to)] }
}

async function incomeExpenditure(ctx: ReportContext) {
  const b = await load(ctx)
  const now = movement(b, ctx.from, ctx.to)
  const back = (d: Date) => new Date(Date.UTC(d.getUTCFullYear() - 1, d.getUTCMonth(), d.getUTCDate()))
  const [oldFrom, oldTo] = [back(ctx.from), back(ctx.to)]
  const withOld = oldTo >= b.start
  const old = withOld ? movement(b, oldFrom, oldTo) : null
  const net = (m: Map<string, { debit: number; credit: number }> | null, a: BookAccount) => { const x = m?.get(a.id); return x ? (a.type === 'INCOME' ? x.credit - x.debit : x.debit - x.credit) : 0 }
  const rows: ReportRow[] = []
  const totals = { INCOME: [0, 0], EXPENSE: [0, 0] }
  for (const type of ['INCOME', 'EXPENSE'] as const) {
    const list = b.accounts.filter((a) => a.type === type).map((a) => ({ a, now: net(now, a), old: net(old, a) })).filter((x) => x.now || x.old)
    totals[type] = [sum(list.map((x) => x.now)), sum(list.map((x) => x.old))]
    rows.push({ kind: 'heading', cells: { item: type === 'INCOME' ? 'Income' : 'Expenditure' } })
    for (const x of list) rows.push({ href: `/reports/ledger?account=${x.a.id}&from=${isoDay(ctx.from)}&to=${isoDay(ctx.to)}`, cells: { item: x.a.name, amount: x.now, last: withOld ? x.old : null } })
    rows.push({ kind: 'subtotal', cells: { item: type === 'INCOME' ? 'Total income' : 'Total expenditure', amount: totals[type][0], last: withOld ? totals[type][1] : null } })
  }
  const left = [totals.INCOME[0] - totals.EXPENSE[0], totals.INCOME[1] - totals.EXPENSE[1]]
  rows.push({ kind: 'subtotal', cells: { item: left[0] >= 0 ? 'Excess of income over expenditure' : 'Excess of expenditure over income', amount: Math.abs(left[0]), last: withOld ? left[1] : null } })
  return {
    columns: [{ key: 'item', label: 'Particulars' }, money('amount', 'This period'), ...(withOld ? [money('last', 'Same period last year')] : [])], rows,
    notes: ['Sinking fund, repairs fund and the education and election collections are not income: they go straight to their funds.', ...(withOld ? ['A minus figure in the last line of last year is an excess of expenditure.'] : []), ...warnings(b, ctx.from)],
  }
}

async function balanceSheet(ctx: ReportContext) {
  const b = await load(ctx)
  const at = balancesAt(b, ctx.to)
  const surplus = surplusOf(b, at)
  const rows: ReportRow[] = []
  const totals: number[] = []
  for (const [title, types, sign] of [['Funds and liabilities', ['FUND', 'LIABILITY'], -1], ['Assets', ['ASSET'], 1]] as const) {
    const group: ReportRow[] = []
    let total = 0
    const lines = b.accounts.filter((a) => (types as readonly string[]).includes(a.type)).map((a) => ({ a, v: sign * (at.get(a.id) ?? 0) })).filter((x) => x.v)
    for (const heading of new Set(lines.map((x) => x.a.heading || ACCOUNT_TYPE_NAMES[x.a.type]))) {
      const inside = lines.filter((x) => (x.a.heading || ACCOUNT_TYPE_NAMES[x.a.type]) === heading)
      group.push(...inside.map((x) => ({ href: `/reports/ledger?account=${x.a.id}&from=${isoDay(yearStart(ctx.to))}&to=${isoDay(ctx.to)}`, cells: { item: x.a.name, heading, amount: x.v } })))
      total += sum(inside.map((x) => x.v))
    }
    if (sign === -1 && surplus) { group.push({ cells: { item: surplus > 0 ? 'Excess of income, this year' : 'Excess of expenditure, this year', heading: 'Income and expenditure account', amount: surplus } }); total += surplus }
    // Debit openings above credit openings: the liabilities side is short, and the other way round
    if (b.differencePaise && (sign === -1) === (b.differencePaise > 0)) { group.push({ cells: { item: 'Difference in opening balances', heading: 'To be put right', amount: Math.abs(b.differencePaise) } }); total += Math.abs(b.differencePaise) }
    rows.push({ kind: 'heading', cells: { item: title } }, ...group, { kind: 'subtotal', cells: { item: `Total ${title.toLowerCase()}`, amount: total } })
    totals.push(total)
  }
  if (totals[0] !== totals[1]) throw fail('server', 'The balance sheet does not agree')
  return { columns: [{ key: 'item', label: 'Particulars' }, { key: 'heading', label: 'Under' }, money('amount', 'Amount')], rows, notes: ['A minus figure is an account on the other side than usual, such as a bank account overdrawn.', ...warnings(b, ctx.to)] }
}

async function receiptsPayments(ctx: ReportContext) {
  const b = await load(ctx)
  const cash = new Set(b.accounts.filter((a) => a.moneyKind).map((a) => a.id))
  const start = ctx.from > b.start ? balancesAt(b, addDays(ctx.from, -1)) : new Map(b.accounts.map((a) => [a.id, a.openingPaise]))
  const end = balancesAt(b, ctx.to)
  const flow = new Map<string, { in: number; out: number }>()
  for (const e of b.entries) {
    if (!within(e.date, ctx.from, ctx.to) || !e.lines.some((l) => cash.has(l.accountId))) continue
    for (const l of e.lines) {
      if (cash.has(l.accountId)) continue
      const f = flow.get(l.accountId) ?? { in: 0, out: 0 }
      flow.set(l.accountId, f)
      if (l.amountPaise < 0) f.in -= l.amountPaise
      else f.out += l.amountPaise
    }
  }
  const rows: ReportRow[] = []
  const side = (title: string, key: 'in' | 'out', balance: Map<string, number>, word: string) => {
    const open = b.accounts.filter((a) => a.moneyKind && balance.get(a.id)).map((a): ReportRow => ({ cells: { item: `${word}: ${a.name}`, amount: balance.get(a.id)! } }))
    const list = b.accounts.filter((a) => flow.get(a.id)?.[key]).map((a): ReportRow => ({ cells: { item: a.name, amount: flow.get(a.id)![key] } }))
    const all = key === 'in' ? [...open, ...list] : [...list, ...open]
    rows.push({ kind: 'heading', cells: { item: title } }, ...all, { kind: 'subtotal', cells: { item: 'Total', amount: sum(all.map((r) => Number(r.cells.amount))) } })
  }
  side('Receipts', 'in', start, 'Opening balance')
  side('Payments', 'out', end, 'Closing balance')
  return { columns: [{ key: 'item', label: 'Particulars' }, money('amount', 'Amount')], rows, notes: ['A bounced cheque is counted as received, and as paid back on the day it bounced. Money moved between bank and cash is left out.', ...warnings(b, ctx.from)] }
}

/** The lines of the given accounts with a running balance */
function ledgerRows(b: Books, accounts: BookAccount[], from: Date, to: Date): ReportRow[] {
  const name = nameOf(b)
  const before = from > b.start ? addDays(from, -1) : null
  const start = before ? balancesAt(b, before) : null
  /** The first day is a 1 April: income and expense accounts start again from nil */
  const turn = !!before && yearStart(before) < yearStart(from)
  const rows: ReportRow[] = []
  for (const a of accounts) {
    let balance = turn && !isLasting(a.type) ? 0 : start ? start.get(a.id) ?? 0 : a.openingPaise
    // Earlier years' surplus reaches the income and expenditure account on 1 April
    if (a.systemKey === 'SURPLUS' && turn) balance -= surplusOf(b, start!)
    const list = b.entries.filter((e) => within(e.date, from, to)).flatMap((e) => { const l = e.lines.filter((x) => x.accountId === a.id); return l.length ? [{ e, amount: sum(l.map((x) => x.amountPaise)) }] : [] })
    if (!list.length && !balance) continue
    rows.push({ kind: 'heading', cells: { date: null, text: accounts.length > 1 ? `${a.name}: opening balance` : 'Opening balance', balance: Math.abs(balance), side: side(balance) } })
    let year = yearStart(from)
    for (const { e, amount } of list) {
      if (yearStart(e.date) > year) { year = yearStart(e.date); if (!isLasting(a.type)) balance = 0 }
      balance += amount
      rows.push({ href: e.href ?? undefined, cells: { date: isoDay(e.date), ref: e.ref, text: e.text, other: e.lines.filter((l) => l.accountId !== a.id && Math.sign(l.amountPaise) !== Math.sign(amount)).map((l) => name(l.accountId)).slice(0, 3).join(', '), debit: amount > 0 ? amount : null, credit: amount < 0 ? -amount : null, balance: Math.abs(balance), side: side(balance) } })
    }
  }
  return rows
}
const LEDGER_COLUMNS: ReportColumn[] = [{ key: 'date', label: 'Date', format: 'date' }, { key: 'ref', label: 'No.' }, { key: 'text', label: 'Particulars' }, { key: 'other', label: 'Other account' }, money('debit', 'Debit', true), money('credit', 'Credit', true), money('balance', 'Balance'), { key: 'side', label: 'Dr/Cr' }]

async function ledger(ctx: ReportContext) {
  const b = await load(ctx)
  const one = ctx.account ? b.accounts.find((a) => a.id === ctx.account) : null
  if (ctx.account && !one) throw fail('notFound', 'Account not found')
  return { ...(one ? { title: `Ledger, ${one.name}` } : {}), columns: LEDGER_COLUMNS, rows: ledgerRows(b, one ? [one] : b.accounts, ctx.from, ctx.to), notes: warnings(b, ctx.from), empty: 'Nothing in this period' }
}
async function cashBook(ctx: ReportContext) {
  const b = await load(ctx)
  const columns = LEDGER_COLUMNS.map((c) => (c.key === 'debit' ? { ...c, label: 'Received' } : c.key === 'credit' ? { ...c, label: 'Paid' } : c))
  return { columns, rows: ledgerRows(b, b.accounts.filter((a) => a.moneyKind), ctx.from, ctx.to), notes: ['Bills of members paid other than in cash are taken to the bank account on the day of payment.', ...warnings(b, ctx.from)], empty: 'Nothing in this period' }
}

async function dayBook(ctx: ReportContext) {
  const b = await load(ctx)
  const name = nameOf(b)
  return {
    columns: [{ key: 'date', label: 'Date', format: 'date' as const }, { key: 'ref', label: 'No.' }, { key: 'text', label: 'Particulars' }, { key: 'account', label: 'Account' }, money('debit', 'Debit', true), money('credit', 'Credit', true)],
    rows: b.entries.filter((e) => within(e.date, ctx.from, ctx.to)).flatMap((e) => e.lines.map((l) => ({ cells: { date: isoDay(e.date), ref: e.ref, text: e.text, account: name(l.accountId), debit: l.amountPaise > 0 ? l.amountPaise : null, credit: l.amountPaise < 0 ? -l.amountPaise : null } }))),
    notes: warnings(b, ctx.from), empty: 'Nothing in this period',
  }
}

async function voucherRegister(ctx: ReportContext) {
  const vouchers = await ctx.db.voucher.findMany({ where: { voucherDate: { gte: ctx.from, lt: addDays(ctx.to, 1) } }, orderBy: [{ voucherDate: 'asc' }, { number: 'asc' }], include: { lines: { orderBy: { sequence: 'asc' }, include: { account: { select: { name: true } } } }, bankEntry: { select: { entryDate: true } } } })
  return {
    columns: [{ key: 'number', label: 'Voucher' }, { key: 'date', label: 'Date', format: 'date' as const }, { key: 'kind', label: 'Kind' }, { key: 'party', label: 'Paid to or received from' }, { key: 'narration', label: 'For' }, { key: 'debit', label: 'Debit' }, { key: 'credit', label: 'Credit' }, money('amount', 'Amount', true), { key: 'bank', label: 'On bank statement', format: 'date' as const }, { key: 'status', label: 'Status' }],
    rows: vouchers.map((v) => ({ href: `/vouchers/${v.id}`, cells: {
      number: v.number, date: isoDay(v.voucherDate), kind: voucherKindLabel(v.kind), party: v.party ?? '', narration: [v.narration, v.reference].filter(Boolean).join(', '),
      debit: v.lines.filter((l) => l.amountPaise > 0).map((l) => l.account.name).join(', '), credit: v.lines.filter((l) => l.amountPaise < 0).map((l) => l.account.name).join(', '),
      amount: v.status === 'POSTED' ? sum(v.lines.map((l) => Math.max(0, Number(l.amountPaise)))) : null, bank: v.bankEntry ? isoDay(v.bankEntry.entryDate) : null, status: `${VOUCHER_STATUS[v.status]?.label ?? v.status}${v.cancelReason ? `: ${v.cancelReason}` : ''}`,
    } })), empty: 'No vouchers in this period',
  }
}

/** Why the bank account in the books and the bank's own statement differ on a day */
async function bankReconciliation(ctx: ReportContext) {
  const [b, lines] = await Promise.all([load(ctx), ctx.db.bankEntry.findMany({ where: { entryDate: { lt: addDays(ctx.to, 1) } }, orderBy: { entryDate: 'asc' } })])
  const banks = new Set(b.accounts.filter((a) => a.moneyKind === 'BANK').map((a) => a.id))
  const at = balancesAt(b, ctx.to)
  const books = sum([...banks].map((id) => at.get(id) ?? 0))
  const cleared = new Set(lines.flatMap((l) => [l.paymentId, l.voucherId]).filter(Boolean))
  const inBooks = b.entries.filter((e) => e.date < addDays(ctx.to, 1)).flatMap((e) => {
    const amount = sum(e.lines.filter((l) => banks.has(l.accountId)).map((l) => l.amountPaise))
    // The statement line of a cheque is its deposit; the day it bounced is another line
    const seen = e.voucherId ? cleared.has(e.voucherId) : amount > 0 && cleared.has(e.paymentId ?? '')
    return amount && !seen ? [{ e, amount }] : []
  })
  const onStatement = lines.filter((l) => l.entryDate >= b.start && l.status !== 'MATCHED')
  const statement = books - sum(inBooks.map((x) => x.amount)) + sum(onStatement.map((l) => Number(l.amountPaise)))
  const row = (date: Date, ref: string, text: string, amount: number, href?: string | null): ReportRow => ({ href: href ?? undefined, cells: { date: isoDay(date), ref, text, amount } })
  return {
    columns: [{ key: 'date', label: 'Date', format: 'date' as const }, { key: 'ref', label: 'No.' }, { key: 'text', label: 'Particulars' }, money('amount', 'Amount')],
    rows: [
      { kind: 'subtotal', cells: { date: null, text: 'Balance in the books', amount: books } },
      { kind: 'heading', cells: { date: null, text: 'Taken off: in the books, not yet on the statement' } }, ...inBooks.map(({ e, amount }) => row(e.date, e.ref, e.text, amount, e.href)),
      { kind: 'heading', cells: { date: null, text: 'Added: on the statement, not in the books' } }, ...onStatement.map((l) => row(l.entryDate, l.reference ?? '', [l.narration, l.note].filter(Boolean).join(': '), Number(l.amountPaise))),
      { kind: 'subtotal', cells: { date: null, text: 'Balance the bank statement should show', amount: statement } },
    ] satisfies ReportRow[],
    notes: ['Compare the last line with the closing balance on the bank\'s own statement. Match entries on the Bank Statement page to make this list short.', ...warnings(b, ctx.to)],
  }
}

async function auditPoints(ctx: ReportContext) {
  const points = await ctx.db.auditPoint.findMany({ orderBy: [{ year: 'desc' }, { createdAt: 'asc' }] })
  return {
    columns: [{ key: 'title', label: 'Point' }, { key: 'year', label: 'Year' }, { key: 'details', label: 'Details' }, { key: 'reply', label: 'Answer' }, { key: 'replied', label: 'Answered on', format: 'date' as const }, { key: 'status', label: 'Status' }],
    rows: points.map((p) => ({ cells: { title: p.title, year: p.year, details: p.details ?? '', reply: p.reply ?? '', replied: p.repliedAt ? isoDay(p.repliedAt) : null, status: AUDIT_POINT_STATUS[p.status]?.label ?? p.status } })), empty: 'No audit points',
  }
}

const def = (key: string, title: string, about: string, takes: ReportDef['takes'], loadIt: ReportDef['load']): ReportDef => ({ key, title, about, group: GROUP, takes, permission: 'view', load: loadIt })
export const ACCOUNT_REPORTS: readonly ReportDef[] = [
  def('income-expenditure', 'Income and expenditure', 'What the year earned and spent, by account', 'period', incomeExpenditure),
  def('balance-sheet', 'Balance sheet', 'What the society has, what it owes, and its funds', 'date', balanceSheet),
  def('receipts-payments', 'Receipts and payments', 'Money in and out of bank and cash, by account', 'period', receiptsPayments),
  def('trial-balance', 'Trial balance', 'The balance of every account', 'date', trialBalance),
  def('cash-book', 'Bank and cash book', 'Every receipt and payment with the balance after it', 'period', cashBook),
  def('ledger', 'Ledger', 'Every account with its entries', 'period', ledger),
  def('day-book', 'Day book', 'Every entry in the order of dates', 'period', dayBook),
  def('voucher-register', 'Voucher register', 'Payments, other receipts, transfers and adjustments', 'period', voucherRegister),
  def('bank-reconciliation', 'Bank reconciliation', 'Why the books and the bank statement differ on a day', 'date', bankReconciliation),
  def('audit-points', 'Audit points', 'What the auditor asked, and the answers', 'nothing', auditPoints),
]
/** What goes in the auditor's file, in this order */
export const AUDIT_PACK = ['income-expenditure', 'balance-sheet', 'receipts-payments', 'trial-balance', 'cash-book', 'ledger', 'voucher-register', 'bank-reconciliation', 'member-balances', 'dues-ageing', 'charges', 'payment-register', 'members', 'shares', 'transfers', 'resolutions', 'audit-points']
