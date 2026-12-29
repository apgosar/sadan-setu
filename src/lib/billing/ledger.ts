import { interestOn, rateSteps, type InterestRules } from './interest'
import { addDays, dayOf, daysBetween } from './periods'

/**
 * A unit's account with the society, worked out from its dues brought forward, its issued bills and its recorded
 * payments. Nothing about the balance is stored: every screen, bill and report calls this, so they always agree.
 *
 * Rules (Maharashtra model bye-laws; the rate of each day and the grace days from lib/billing/interest.ts):
 * - Interest is simple interest a year on the charges of a bill (and on the dues brought forward) left unpaid after
 *   the due date plus the grace days (those in force on the bill date). There is no interest on interest.
 * - A payment settles billed interest first, then the oldest charges first. Anything over is an advance, used for the
 *   next bill.
 * - The interest a bill charges is everything accrued up to its bill date less the interest already billed, so a
 *   payment entered late (with its real date) corrects the next bill by itself.
 * Client-safe and pure: all amounts in paise.
 */

export interface LedgerBill { id: string; number: string | null; billDate: Date | string; dueDate: Date | string; chargesPaise: number; interestPaise: number; label?: string }
export interface LedgerPayment { id: string; receiptNo: string | null; paidOn: Date | string; amountPaise: number; mode?: string; reference?: string | null }

export interface LedgerInput {
  openingPaise: number
  /** When the dues brought forward were owed from */
  openingDate: Date | string | null
  bills: LedgerBill[]
  payments: LedgerPayment[]
  interest: InterestRules
}

export interface LedgerEntry {
  date: Date
  kind: 'OPENING' | 'BILL' | 'PAYMENT'
  id: string | null
  ref: string
  debitPaise: number
  creditPaise: number
  balancePaise: number
}

export interface Ledger {
  entries: LedgerEntry[]
  /** What the unit owes now (negative: paid in advance) */
  balancePaise: number
  /** Of that, what is past its due date */
  overduePaise: number
  /** What is unpaid, by how many days it is past its due date (an advance is not taken off: it is 0 while dues remain) */
  ageing: Ageing
  /** The due date of the oldest charge still unpaid */
  oldestUnpaidDue: Date | null
  /** Interest accrued to `asOf`, in paise (unrounded) */
  accruedInterest: number
  /** Interest accrued but not yet put on a bill */
  unbilledInterestPaise: number
  lastPayment: { date: Date; amountPaise: number } | null
}

export interface Ageing { notDue: number; upTo30: number; upTo60: number; upTo90: number; over90: number }
const ageBand = (days: number): keyof Ageing => (days <= 0 ? 'notDue' : days <= 30 ? 'upTo30' : days <= 60 ? 'upTo60' : days <= OVERDUE_DAYS ? 'upTo90' : 'over90')

interface Due { due: Date; interestFrom: Date; unpaid: number; isInterest: boolean }

const time = (d: Date | string) => dayOf(d).getTime()

export function buildLedger(input: LedgerInput, asOf: Date | string = new Date()): Ledger {
  const until = dayOf(asOf)
  const steps = rateSteps(input.interest)
  const dues: Due[] = []
  let advance = 0
  let accrued = 0
  let billedInterest = 0
  let clock: Date | null = null

  /** Interest on what is overdue, from the clock to `to` */
  const accrueTo = (to: Date) => {
    if (clock) {
      for (const d of dues) {
        if (d.isInterest || d.unpaid <= 0) continue
        const from = Math.max(clock.getTime(), d.interestFrom.getTime())
        // Each stretch of days at the rate that applied then
        steps.forEach((step, i) => {
          const days = (Math.min(to.getTime(), steps[i + 1]?.after ?? Infinity) - Math.max(from, step.after)) / 86_400_000
          if (days > 0) accrued += d.unpaid * (step.ratePercent / 100 / 365) * days
        })
      }
    }
    clock = to
  }
  /** Settle dues with money paid: billed interest first, then the oldest charges */
  const settle = (amount: number) => {
    let left = amount
    const order = [...dues.filter((d) => d.isInterest), ...dues.filter((d) => !d.isInterest)].filter((d) => d.unpaid > 0)
    for (const d of order) {
      if (left <= 0) break
      const take = Math.min(left, d.unpaid)
      d.unpaid -= take
      left -= take
    }
    return left
  }
  const addDue = (billed: Date, due: Date, amount: number, isInterest: boolean) => {
    if (amount <= 0) return
    const d: Due = { due, interestFrom: addDays(due, interestOn(input.interest, billed).graceDays), unpaid: amount, isInterest }
    dues.push(d)
    dues.sort((a, b) => a.due.getTime() - b.due.getTime())
    if (advance > 0) advance = settle(advance)
  }

  type Event = { at: number; order: number; apply: () => LedgerEntry | null }
  const events: Event[] = []
  let balance = 0
  const entry = (e: Omit<LedgerEntry, 'balancePaise'>): LedgerEntry => {
    balance += e.debitPaise - e.creditPaise
    return { ...e, balancePaise: balance }
  }

  if (input.openingPaise !== 0) {
    const date = dayOf(input.openingDate ?? input.bills.map((b) => b.billDate).sort((a, b) => time(a) - time(b))[0] ?? until)
    events.push({
      at: date.getTime(), order: 0, apply: () => {
        if (input.openingPaise > 0) addDue(date, date, input.openingPaise, false)
        else advance += settle(-input.openingPaise)
        return entry({ date, kind: 'OPENING', id: null, ref: 'Dues brought forward', debitPaise: Math.max(input.openingPaise, 0), creditPaise: Math.max(-input.openingPaise, 0) })
      },
    })
  }
  for (const b of input.bills) {
    const date = dayOf(b.billDate)
    events.push({
      at: date.getTime(), order: 1, apply: () => {
        billedInterest += b.interestPaise
        addDue(date, dayOf(b.dueDate), b.interestPaise, true)
        addDue(date, dayOf(b.dueDate), b.chargesPaise, false)
        return entry({ date, kind: 'BILL', id: b.id, ref: [b.number ? `Bill ${b.number}` : 'Bill', b.label].filter(Boolean).join(' · '), debitPaise: b.chargesPaise + b.interestPaise, creditPaise: 0 })
      },
    })
  }
  for (const p of input.payments) {
    const date = dayOf(p.paidOn)
    events.push({
      at: date.getTime(), order: 2, apply: () => {
        advance += settle(p.amountPaise)
        return entry({ date, kind: 'PAYMENT', id: p.id, ref: [p.receiptNo ? `Receipt ${p.receiptNo}` : 'Payment', p.reference].filter(Boolean).join(' · '), debitPaise: 0, creditPaise: p.amountPaise })
      },
    })
  }

  const entries: LedgerEntry[] = []
  for (const ev of events.filter((e) => e.at <= until.getTime()).sort((a, b) => a.at - b.at || a.order - b.order)) {
    accrueTo(new Date(ev.at))
    const e = ev.apply()
    if (e) entries.push(e)
  }
  accrueTo(until)

  const unpaid = dues.filter((d) => d.unpaid > 0)
  const overdue = unpaid.filter((d) => d.due.getTime() < until.getTime())
  const ageing: Ageing = { notDue: 0, upTo30: 0, upTo60: 0, upTo90: 0, over90: 0 }
  for (const d of unpaid) ageing[ageBand(daysBetween(d.due, until))] += d.unpaid
  const payments = entries.filter((e) => e.kind === 'PAYMENT')
  const last = payments[payments.length - 1]
  return {
    entries,
    balancePaise: balance,
    overduePaise: overdue.reduce((s, d) => s + d.unpaid, 0),
    ageing,
    oldestUnpaidDue: unpaid[0]?.due ?? null,
    accruedInterest: accrued,
    unbilledInterestPaise: Math.max(0, Math.round(accrued) - billedInterest),
    lastPayment: last ? { date: last.date, amountPaise: last.creditPaise } : null,
  }
}

/** Days the oldest unpaid charge is past its due date (0 when nothing is overdue). */
export const daysOverdue = (ledger: Ledger, asOf: Date = new Date()) =>
  ledger.oldestUnpaidDue && ledger.overduePaise > 0 ? Math.max(0, Math.round((dayOf(asOf).getTime() - ledger.oldestUnpaidDue.getTime()) / 86_400_000)) : 0

/** Dues are overdue (red in the building view) once the oldest unpaid charge is this many days past its due date. */
export const OVERDUE_DAYS = 90

/** The dues colour of a unit in the building view (lib/status.ts UNIT_COLOR_STATUS). */
export const duesStatus = (a: { balancePaise: number; daysOverdue: number }) =>
  a.balancePaise <= 0 ? 'DUES_CLEAR' : a.daysOverdue > OVERDUE_DAYS ? 'DUES_OVERDUE' : 'DUES_PENDING'
