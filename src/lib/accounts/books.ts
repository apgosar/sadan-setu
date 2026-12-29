import type { SocietyDb } from '@/lib/db'
import { addDays, dayOf, utcDay } from '@/lib/billing/periods'
import { fail } from '@/lib/errors'
import { paymentModeLabel, voucherKindLabel } from '@/lib/status'
import { isLasting, systemKeyOfPurpose } from './chart'

/**
 * The society's books in double entry. Members' bills and payments are NOT stored a second time: they are worked into
 * entries here from their own tables, beside the vouchers people make, so the books always agree with the units'
 * accounts. Amounts are whole paise: debit positive, credit negative; every entry adds up to nil.
 */
export interface BookAccount { id: string; name: string; type: string; heading: string; systemKey: string | null; moneyKind: string | null; openingPaise: number; isActive: boolean; sequence: number }
export interface BookLine { accountId: string; amountPaise: number }
export interface BookEntry { date: Date; ref: string; text: string; lines: BookLine[]; href: string | null; paymentId?: string; voucherId?: string }
export interface Books {
  start: Date
  lockedTo: Date | null
  accounts: BookAccount[]
  /** By date */
  entries: BookEntry[]
  /** The openings do not add up to nil by this much (debit positive): shown until it is put right */
  differencePaise: number
}

const sum = (list: number[]) => list.reduce((s, n) => s + n, 0)

export async function loadBooks(db: SocietyDb, societyId: string): Promise<Books | null> {
  const society = await db.society.findUniqueOrThrow({ where: { id: societyId }, select: { booksStartDate: true, booksLockedTo: true } })
  if (!society.booksStartDate) return null
  const start = dayOf(society.booksStartDate)
  const [rows, heads, bills, payments, vouchers, broughtForward, billedBefore, paidBefore] = await Promise.all([
    db.account.findMany({ orderBy: [{ sequence: 'asc' }, { name: 'asc' }] }),
    db.billHead.findMany({ select: { id: true, purpose: true, accountId: true } }),
    db.bill.findMany({ where: { status: 'ISSUED', billDate: { gte: start } }, select: { runId: true, billDate: true, chargesPaise: true, interestPaise: true, run: { select: { label: true } }, lines: { select: { headId: true, amountPaise: true } } } }),
    // One taken before the books start but bounced after counts as received, then taken back
    db.payment.findMany({ where: { OR: [{ paidOn: { gte: start } }, { status: { not: 'RECORDED' }, statusDate: { gte: start } }] }, select: { id: true, paidOn: true, amountPaise: true, mode: true, reference: true, receiptNo: true, status: true, statusDate: true, unit: { select: { unitNumber: true } } } }),
    db.voucher.findMany({ where: { status: 'POSTED' }, include: { lines: { orderBy: { sequence: 'asc' } } } }),
    db.unit.aggregate({ _sum: { openingBalancePaise: true } }),
    db.bill.aggregate({ where: { status: 'ISSUED', billDate: { lt: start } }, _sum: { chargesPaise: true, interestPaise: true } }),
    db.payment.aggregate({ where: { paidOn: { lt: start }, OR: [{ status: 'RECORDED' }, { statusDate: { gte: start } }] }, _sum: { amountPaise: true } }),
  ])
  const key = new Map(rows.filter((a) => a.systemKey).map((a) => [a.systemKey!, a.id]))
  const system = (k: string) => {
    const id = key.get(k)
    if (!id) throw fail('server', `The account ${k} is missing from the books`)
    return id
  }
  const headAccount = new Map(heads.map((h) => [h.id, h.accountId ?? system(systemKeyOfPurpose(h.purpose))]))
  const members = system('MEMBERS')
  const openingDues = (broughtForward._sum.openingBalancePaise ?? 0) + (billedBefore._sum.chargesPaise ?? 0) + (billedBefore._sum.interestPaise ?? 0) - (paidBefore._sum.amountPaise ?? 0)
  const accounts: BookAccount[] = rows.map((a) => ({
    id: a.id, name: a.name, type: a.type, heading: a.heading, systemKey: a.systemKey, moneyKind: a.moneyKind, isActive: a.isActive, sequence: a.sequence, openingPaise: a.id === members ? openingDues : Number(a.openingPaise),
  }))

  const entries: BookEntry[] = []
  // A month's bills are one entry
  const runs = new Map<string, { date: Date; label: string; count: number; total: number; to: Map<string, number> }>()
  for (const b of bills) {
    const run = runs.get(b.runId) ?? { date: b.billDate, label: b.run.label, count: 0, total: 0, to: new Map() }
    runs.set(b.runId, run)
    const credit = (accountId: string, paise: number) => { if (paise) run.to.set(accountId, (run.to.get(accountId) ?? 0) + paise) }
    for (const l of b.lines) credit((l.headId && headAccount.get(l.headId)) || system('OTHER'), l.amountPaise)
    credit(system('OTHER'), b.chargesPaise - sum(b.lines.map((l) => l.amountPaise)))
    credit(system('MEMBER_INTEREST'), b.interestPaise)
    run.count += 1
    run.total += b.chargesPaise + b.interestPaise
  }
  for (const [id, r] of runs) entries.push({ date: r.date, ref: 'Bills', text: `Maintenance bills, ${r.label} (${r.count})`, href: `/billing/${id}`, lines: [{ accountId: members, amountPaise: r.total }, ...[...r.to].map(([accountId, paise]) => ({ accountId, amountPaise: -paise }))] })

  for (const p of payments) {
    const money = system(p.mode === 'CASH' ? 'CASH' : 'BANK')
    const text = [`Received from ${p.unit.unitNumber}`, paymentModeLabel(p.mode), p.reference].filter(Boolean).join(', ')
    if (p.paidOn >= start) entries.push({ date: p.paidOn, ref: p.receiptNo ?? 'Receipt', text, href: `/api/payments/${p.id}/receipt`, paymentId: p.id, lines: [{ accountId: money, amountPaise: p.amountPaise }, { accountId: members, amountPaise: -p.amountPaise }] })
    if (p.status !== 'RECORDED') {
      const back = p.statusDate && p.statusDate > p.paidOn ? p.statusDate : p.paidOn
      entries.push({ date: back, ref: p.receiptNo ?? 'Receipt', text: `${p.status === 'BOUNCED' ? 'Cheque bounced' : 'Receipt reversed'}: ${p.unit.unitNumber}${p.reference ? `, ${p.reference}` : ''}`, href: `/api/payments/${p.id}/receipt`, paymentId: p.id, lines: [{ accountId: members, amountPaise: p.amountPaise }, { accountId: money, amountPaise: -p.amountPaise }] })
    }
  }
  for (const v of vouchers) entries.push({ date: v.voucherDate, ref: v.number, text: [v.party, v.narration, v.reference].filter(Boolean).join(', ') || voucherKindLabel(v.kind), href: `/vouchers/${v.id}`, voucherId: v.id, lines: v.lines.map((l) => ({ accountId: l.accountId, amountPaise: Number(l.amountPaise) })) })
  entries.sort((a, b) => a.date.getTime() - b.date.getTime() || a.ref.localeCompare(b.ref, undefined, { numeric: true }))
  return { start, lockedTo: society.booksLockedTo, accounts, entries, differencePaise: sum(accounts.map((a) => a.openingPaise)) }
}

export async function booksOrFail(db: SocietyDb, societyId: string): Promise<Books> {
  const books = await loadBooks(db, societyId)
  if (!books) throw fail('conflict', 'Set up the accounts first, on the Accounts page')
  return books
}

/** 1 April of the co-operative year a day falls in */
export const yearStart = (d: Date) => utcDay(d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1, 3)

/**
 * What stands in each account at the end of a day. Income and expense start again from nil every 1 April: what earlier
 * years left over is added to the income and expenditure account, so no closing entries are needed.
 */
export function balancesAt(books: Books, day: Date): Map<string, number> {
  const from = yearStart(day)
  const type = new Map(books.accounts.map((a) => [a.id, a.type]))
  const out = new Map(books.accounts.map((a) => [a.id, a.openingPaise]))
  const surplus = books.accounts.find((a) => a.systemKey === 'SURPLUS')!.id
  const until = addDays(day, 1)
  for (const e of books.entries) {
    if (e.date >= until) break
    for (const l of e.lines) {
      const to = isLasting(type.get(l.accountId)!) || e.date >= from ? l.accountId : surplus
      out.set(to, (out.get(to) ?? 0) + l.amountPaise)
    }
  }
  return out
}

/** Debits and credits of each account between two days, both included */
export function movement(books: Books, from: Date, to: Date): Map<string, { debit: number; credit: number }> {
  const out = new Map(books.accounts.map((a) => [a.id, { debit: 0, credit: 0 }]))
  for (const e of books.entries) {
    if (e.date < from || e.date >= addDays(to, 1)) continue
    for (const l of e.lines) {
      const m = out.get(l.accountId)!
      if (l.amountPaise >= 0) m.debit += l.amountPaise
      else m.credit -= l.amountPaise
    }
  }
  return out
}
/** Income less expenses in a year, up to a day: positive = more income */
export function surplusOf(books: Books, balances: Map<string, number>): number {
  return -sum(books.accounts.filter((a) => !isLasting(a.type)).map((a) => balances.get(a.id) ?? 0))
}
