import { beforeEach, expect, it } from 'vitest'
import { setInterestRate, removeInterestRate } from '@/lib/billing/rates'
import { billingSettings, unitAccount } from '@/lib/billing/accounts'
import { PaymentSchema, recordPayment as record, setPaymentStatus } from '@/lib/billing/payments'
import { utcDay } from '@/lib/billing/periods'
import { BillLinesSchema, createRun, deleteRun, issueRun, recalculateRun, updateBillLines } from '@/lib/billing/runs'
import { describeDb, resetDb, seedSociety } from './helpers/db'

async function setup() {
  const s = await seedSociety({ units: 3 })
  const actor = { societyId: s.society.id, userId: s.user.id }
  await s.db.society.update({ where: { id: s.society.id }, data: { billingCycle: 'QUARTERLY', billDueDays: 15, interestCapFrom: utcDay(2026, 6, 2) } })
  await s.db.interestRate.create({ data: { societyId: s.society.id, fromDate: utcDay(2020, 3, 1), ratePercent: 21 } })
  const svc = await s.db.billHead.create({ data: { societyId: s.society.id, name: 'Service charges', method: 'PER_SQFT', ratePaise: 300, areaBasis: 'CARPET', sequence: 1 } })
  await s.db.billHead.create({ data: { societyId: s.society.id, name: 'Sinking fund', method: 'FIXED', ratePaise: 20_000, sequence: 2 } })
  await s.db.billHead.create({ data: { societyId: s.society.id, name: 'Repairs', method: 'MANUAL', sequence: 3 } })
  await s.db.billHead.create({ data: { societyId: s.society.id, name: 'Non-occupancy', method: 'PERCENT_OF_HEADS', percent: 10, baseHeadIds: [svc.id], onlyTenanted: true, sequence: 4 } })
  return { ...s, actor }
}

// Payments go through the form's own validation: amounts in rupees
const recordPayment = (db: Parameters<typeof record>[0], actor: Parameters<typeof record>[1], input: Record<string, unknown>) => record(db, actor, PaymentSchema.parse(input))

const RUN = { periodStart: utcDay(2026, 3, 1), billDate: utcDay(2026, 3, 1), dueDate: utcDay(2026, 3, 15) }

describeDb('bill runs and payments', () => {
  beforeEach(resetDb)

  it('makes draft bills from the heads for a quarter, and issues them numbered in unit order', async () => {
    const { db, actor, units } = await setup()
    await db.unit.update({ where: { id: units[1].id }, data: { occupancy: 'TENANTED', openingBalancePaise: 50_000 } })
    const run = await createRun(db, actor, RUN)
    expect(run).toMatchObject({ label: 'Apr–Jun 2026', status: 'DRAFT' })

    const bills = await db.bill.findMany({ where: { runId: run.id }, include: { lines: true, unit: true }, orderBy: { unit: { unitNumber: 'asc' } } })
    // 650 sq ft × ₹3 × 3 = ₹5,850; sinking fund ₹200 × 3 = ₹600
    expect(bills[0]).toMatchObject({ chargesPaise: 645_000, previousBalancePaise: 0, totalDuePaise: 645_000, status: 'DRAFT', number: null })
    // The tenanted unit also pays 10% of service charges, on top of what it brought forward
    expect(bills[1].lines.map((l) => l.name)).toEqual(['Service charges', 'Sinking fund', 'Non-occupancy'])
    expect(bills[1]).toMatchObject({ chargesPaise: 703_500, previousBalancePaise: 50_000, totalDuePaise: 753_500 })

    // A one-off charge typed on a draft survives a recalculation
    const repairs = await db.billHead.findFirstOrThrow({ where: { name: 'Repairs' } })
    await updateBillLines(db, actor, bills[0].id, BillLinesSchema.parse({ lines: [...bills[0].lines.map((l) => ({ headId: l.headId, name: l.name, amount: l.amountPaise / 100 })), { headId: repairs.id, name: 'Repairs', amount: 1000 }] }))
    await recalculateRun(db, actor, run.id)
    expect((await db.bill.findUniqueOrThrow({ where: { id: bills[0].id } })).chargesPaise).toBe(745_000)

    await expect(createRun(db, actor, { ...RUN, periodStart: utcDay(2026, 6, 1) })).rejects.toThrow(/draft bills for Apr–Jun 2026/)
    expect(await issueRun(db, actor, run.id)).toBe(3)
    const issued = await db.bill.findMany({ where: { runId: run.id }, orderBy: { number: 'asc' }, include: { unit: true } })
    expect(issued.map((b) => [b.number, b.unit.unitNumber])).toEqual([['B/26-27/0001', 'A-101'], ['B/26-27/0002', 'A-102'], ['B/26-27/0003', 'A-103']])
    await expect(updateBillLines(db, actor, bills[0].id, { lines: [] })).rejects.toThrow(/already issued/)
    await expect(createRun(db, actor, RUN)).rejects.toThrow(/already been made/)
  })

  it('carries what is unpaid to the next bill with interest, and credits payments', async () => {
    const { db, actor, society, units } = await setup()
    const q1 = await createRun(db, actor, RUN)
    await issueRun(db, actor, q1.id)

    // Unit 1 pays in full on time; unit 2 pays nothing
    const p = await recordPayment(db, actor, { unitId: units[0].id, amount: 6450, paidOn: utcDay(2026, 3, 10), mode: 'UPI', reference: '412345678901' })
    expect(p.receiptNo).toBe('R/26-27/0001')

    const q2 = await createRun(db, actor, { periodStart: utcDay(2026, 6, 1), billDate: utcDay(2026, 6, 1), dueDate: utcDay(2026, 6, 15) })
    await issueRun(db, actor, q2.id)
    const next = await db.bill.findMany({ where: { runId: q2.id }, orderBy: { number: 'asc' } })
    expect(next[0]).toMatchObject({ previousBalancePaise: 0, interestPaise: 0, totalDuePaise: 645_000 })
    // ₹6,450 unpaid from 15 Apr to 1 Jul (77 days) at 21%: ₹285.74, rounded to ₹286
    expect(next[1]).toMatchObject({ previousBalancePaise: 645_000, interestPaise: 28_600, totalDuePaise: 645_000 + 645_000 + 28_600 })

    const settings = await billingSettings(db, society.id)
    const account = await unitAccount(db, settings, units[1].id, utcDay(2026, 6, 2))
    expect(account.balancePaise).toBe(1_318_600)
    expect(account.entries.map((e) => e.kind)).toEqual(['BILL', 'BILL'])
  })

  it('warns about a reference already recorded, and takes a bounced cheque out of the account', async () => {
    const { db, actor, society, units } = await setup()
    const input = { unitId: units[0].id, amount: 1000, paidOn: utcDay(2026, 3, 10), mode: 'CHEQUE' as const, reference: '000123' }
    const cheque = await recordPayment(db, actor, input)
    await expect(recordPayment(db, actor, { ...input, unitId: units[1].id })).rejects.toThrow(/000123 is already recorded/)
    const second = await recordPayment(db, actor, { ...input, unitId: units[1].id, allowDuplicate: true })
    expect(second.receiptNo).toBe('R/26-27/0002')

    const settings = await billingSettings(db, society.id)
    expect((await unitAccount(db, settings, units[0].id)).balancePaise).toBe(-100_000)
    await setPaymentStatus(db, actor, cheque.id, { status: 'BOUNCED', date: utcDay(2026, 3, 14), reason: 'Insufficient funds' })
    expect((await unitAccount(db, settings, units[0].id)).balancePaise).toBe(0)
    await expect(setPaymentStatus(db, actor, cheque.id, { status: 'REVERSED', date: utcDay(2026, 3, 14), reason: 'again' })).rejects.toThrow(/already marked/)
  })

  it('refuses a proof photo of another society, and lets a draft run be deleted', async () => {
    const { db, actor, units } = await setup()
    await expect(recordPayment(db, actor, { unitId: units[0].id, amount: 10, paidOn: new Date(), mode: 'CASH', proofKey: 'societies/other/payments/x.jpg' })).rejects.toThrow(/photo/)
    const run = await createRun(db, actor, RUN)
    await deleteRun(db, actor, run.id)
    expect(await db.bill.count()).toBe(0)
  })

  it('starts a new interest rate only after the days already billed, and holds it to 12% under the 2026 Rules', async () => {
    const { db, actor, society } = await setup()
    // Nothing billed yet: a rate can start on any past date
    await setInterestRate(db, actor, { fromDate: utcDay(2025, 3, 1), ratePercent: 18, graceDays: 0 })
    const run = await createRun(db, actor, RUN)
    await issueRun(db, actor, run.id)

    await expect(setInterestRate(db, actor, { fromDate: RUN.billDate, ratePercent: 10, graceDays: 0 })).rejects.toThrow(/already on issued bills/)
    const first = await db.interestRate.findFirstOrThrow({ orderBy: { fromDate: 'asc' } })
    await expect(removeInterestRate(db, actor, first.id)).rejects.toThrow(/already on issued bills/)
    // The limit starts on 2 July in this society: 21% may start before it, not from it
    await expect(setInterestRate(db, actor, { fromDate: utcDay(2026, 6, 2), ratePercent: 12.5, graceDays: 0 })).rejects.toThrow(/more than 12%/)
    await setInterestRate(db, actor, { fromDate: utcDay(2026, 5, 1), ratePercent: 21, graceDays: 0 })
    const next = await setInterestRate(db, actor, { fromDate: utcDay(2026, 6, 2), ratePercent: 12, graceDays: 0 })
    // Typed again for the same date, it replaces the one before
    await setInterestRate(db, actor, { fromDate: utcDay(2026, 6, 2), ratePercent: 9, graceDays: 5 })
    expect((await billingSettings(db, society.id)).interest.terms.map((t) => t.ratePercent)).toEqual([21, 18, 21, 9])
    await removeInterestRate(db, actor, next.id)
    expect(await db.interestRate.count()).toBe(3)
  })
})
