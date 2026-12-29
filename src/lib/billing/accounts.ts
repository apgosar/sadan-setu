import type { SocietyDb, SocietyTx } from '@/lib/db'
import type { InterestRules } from './interest'
import { buildLedger, daysOverdue, type Ledger } from './ledger'

export { duesStatus, OVERDUE_DAYS } from './ledger'

/**
 * Units' accounts, read from the database: each unit's dues brought forward, its issued bills and its recorded
 * payments, run through buildLedger(). The building view, the dashboard, the dues list, the unit page and the bill run
 * all read balances through here.
 */

type Db = SocietyDb | SocietyTx

export interface BillingSettings { interest: InterestRules; openingBalanceDate: Date | null }

export interface UnitAccount extends Ledger {
  unitId: string
  daysOverdue: number
}

export async function billingSettings(db: Db, societyId: string): Promise<BillingSettings & { billingCycle: string; billDueDays: number; billPrefix: string; receiptPrefix: string; roundBills: boolean }> {
  const [{ interestCapFrom, ...s }, interest] = await Promise.all([
    db.society.findUniqueOrThrow({
      where: { id: societyId },
      select: { interestCapFrom: true, openingBalanceDate: true, billingCycle: true, billDueDays: true, billPrefix: true, receiptPrefix: true, roundBills: true },
    }),
    interestTerms(db),
  ])
  return { ...s, interest: { terms: interest, capFrom: interestCapFrom } }
}

/** The society's interest rates, oldest first. */
export const interestTerms = (db: Db) => db.interestRate.findMany({ orderBy: { fromDate: 'asc' }, select: { id: true, fromDate: true, ratePercent: true, graceDays: true } })

/**
 * The accounts of the given units (all units when `unitIds` is left out) as on `asOf`.
 * `beforeRunId` leaves out the bills of one run, for working out that run's own bills.
 */
export async function unitAccounts(db: Db, settings: BillingSettings, opts: { unitIds?: string[]; asOf?: Date; excludeRunId?: string } = {}): Promise<Map<string, UnitAccount>> {
  const unitWhere = opts.unitIds ? { id: { in: opts.unitIds } } : {}
  const [units, bills, payments] = await Promise.all([
    db.unit.findMany({ where: unitWhere, select: { id: true, openingBalancePaise: true } }),
    db.bill.findMany({
      where: { status: 'ISSUED', ...(opts.unitIds ? { unitId: { in: opts.unitIds } } : {}), ...(opts.excludeRunId ? { runId: { not: opts.excludeRunId } } : {}) },
      select: { id: true, unitId: true, number: true, billDate: true, dueDate: true, chargesPaise: true, interestPaise: true, run: { select: { label: true } } },
    }),
    db.payment.findMany({
      where: { status: 'RECORDED', ...(opts.unitIds ? { unitId: { in: opts.unitIds } } : {}) },
      select: { id: true, unitId: true, receiptNo: true, paidOn: true, amountPaise: true, mode: true, reference: true },
    }),
  ])
  const group = <T extends { unitId: string }>(rows: T[]) => {
    const m = new Map<string, T[]>()
    for (const r of rows) m.set(r.unitId, [...(m.get(r.unitId) ?? []), r])
    return m
  }
  const billsBy = group(bills)
  const paymentsBy = group(payments)
  const asOf = opts.asOf ?? new Date()
  const out = new Map<string, UnitAccount>()
  for (const u of units) {
    const ledger = buildLedger({
      openingPaise: u.openingBalancePaise,
      openingDate: settings.openingBalanceDate,
      bills: (billsBy.get(u.id) ?? []).map((b) => ({ ...b, label: b.run.label })),
      payments: paymentsBy.get(u.id) ?? [],
      interest: settings.interest,
    }, asOf)
    out.set(u.id, { ...ledger, unitId: u.id, daysOverdue: daysOverdue(ledger, asOf) })
  }
  return out
}

/** One unit's account. */
export async function unitAccount(db: Db, settings: BillingSettings, unitId: string, asOf?: Date): Promise<UnitAccount> {
  const map = await unitAccounts(db, settings, { unitIds: [unitId], asOf })
  const account = map.get(unitId)
  if (!account) throw new Error('Unit not found')
  return account
}
