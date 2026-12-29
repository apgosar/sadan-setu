import ExcelJS from 'exceljs'
import { beforeEach, expect, it } from 'vitest'
import { setBooksStart } from '@/lib/accounts/manage'
import { importStatement, updateBankEntry } from '@/lib/billing/bank'
import { PaymentSchema, recordPayment, setPaymentStatus } from '@/lib/billing/payments'
import { queueReminders, runAutomaticReminders, sendReminders } from '@/lib/billing/reminders'
import { addDays, dayOf, utcDay } from '@/lib/billing/periods'
import { createRun, issueRun } from '@/lib/billing/runs'
import { reportsToExcel } from '@/lib/reports/excel'
import { loadReport, REPORTS } from '@/lib/reports/registry'
import { totalsOf } from '@/lib/reports/table'
import { describeDb, resetDb, seedSociety } from './helpers/db'

const today = dayOf(new Date())
const iso = (d: Date) => d.toISOString().slice(0, 10)

/** Two units billed ₹1,000 each, 40 days ago, due 25 days ago */
async function setup(units = 2) {
  const s = await seedSociety({ units })
  const actor = { societyId: s.society.id, userId: s.user.id }
  await s.db.billHead.create({ data: { societyId: s.society.id, name: 'Service charges', method: 'FIXED', ratePaise: 100_000, sequence: 1 } })
  const run = await createRun(s.db, actor, { periodStart: addDays(today, -40), billDate: addDays(today, -40), dueDate: addDays(today, -25) })
  await issueRun(s.db, actor, run.id)
  await s.db.ownership.create({ data: { societyId: s.society.id, unitId: s.units[0].id, name: 'Ramesh Patil', mobile: '9820012345' } })
  return { ...s, actor }
}
const pay = (s: Awaited<ReturnType<typeof setup>>, unit: number, reference: string, extra = {}) =>
  recordPayment(s.db, s.actor, PaymentSchema.parse({ unitId: s.units[unit].id, amount: 1000, paidOn: addDays(today, -10), mode: 'UPI', reference, ...extra }))
const csv = (...lines: string[]) => Buffer.from(['Date,Narration,Ref No,Withdrawal,Deposit', ...lines].join('\n'))

describeDb('bank statement', () => {
  beforeEach(resetDb)

  it('matches equal amount and reference by itself, once, however often it is loaded', async () => {
    const s = await setup()
    const payment = await pay(s, 0, '412345678901')
    const file = csv(`${iso(addDays(today, -10))},UPI/PATIL,412345678901,,1000`, `${iso(addDays(today, -9))},UPI/A-102/SHAH,512345678901,,1000`, `${iso(addDays(today, -9))},FEE,,20,`, `${iso(addDays(today, -9))},FEE,,20,`)
    expect(await importStatement(s.db, s.actor, file)).toEqual({ added: 4, already: 0, matched: 1, skipped: 0 })
    expect(await importStatement(s.db, s.actor, file)).toMatchObject({ added: 0, already: 4, matched: 0 })
    const entries = await s.db.bankEntry.findMany({ orderBy: { narration: 'asc' } })
    expect(entries.find((e) => e.paymentId === payment.id)).toMatchObject({ status: 'MATCHED', reference: '412345678901' })

    // The other receipt: recorded from the statement, then a second attempt is refused and leaves no payment behind
    const other = entries.find((e) => e.narration.includes('SHAH'))!
    const input = PaymentSchema.parse({ unitId: s.units[1].id, amount: 1000, paidOn: other.entryDate, mode: 'UPI', reference: '512345678901' })
    await recordPayment(s.db, s.actor, input, other.id)
    await expect(recordPayment(s.db, s.actor, { ...input, allowDuplicate: true }, other.id)).rejects.toThrow(/already matched/)
    expect(await s.db.payment.count()).toBe(2)
  })

  it('refuses a different amount or another society\'s payment, and frees the line when a payment is reversed', async () => {
    const s = await setup()
    const other = await setup()
    await importStatement(s.db, s.actor, csv(`${iso(today)},DEPOSIT,,,1000`, `${iso(today)},DEPOSIT 2,,,999`))
    const [thousand, less] = await s.db.bankEntry.findMany({ orderBy: { amountPaise: 'desc' } })
    const mine = await pay(s, 0, '612345678901')
    const theirs = await pay(other, 0, '712345678901')
    await expect(updateBankEntry(s.db, s.actor, less.id, { action: 'match', paymentId: mine.id })).rejects.toThrow(/different amounts/)
    await expect(updateBankEntry(s.db, s.actor, thousand.id, { action: 'match', paymentId: theirs.id })).rejects.toThrow(/of this society/)
    await expect(updateBankEntry(other.db, other.actor, thousand.id, { action: 'match', paymentId: theirs.id })).rejects.toThrow(/not found/)
    await updateBankEntry(s.db, s.actor, thousand.id, { action: 'match', paymentId: mine.id })
    await setPaymentStatus(s.db, s.actor, mine.id, { status: 'REVERSED', date: today, reason: 'Entered twice' })
    expect(await s.db.bankEntry.findUnique({ where: { id: thousand.id } })).toMatchObject({ status: 'UNMATCHED', paymentId: null })
  })
})

describeDb('reminders', () => {
  beforeEach(resetDb)

  it('goes to units that owe and have a mobile number, and not again within days', async () => {
    const s = await setup()
    const ids = s.units.map((u) => u.id)
    const first = await queueReminders(s.db, s.actor, ids)
    expect(first).toMatchObject({ noMobile: 1, skipped: 0 })
    expect(await sendReminders(s.db, s.society.id, first.ids)).toBe(1)
    expect(await sendReminders(s.db, s.society.id, first.ids)).toBe(0)
    expect(await s.db.paymentReminder.findFirst({ where: { unitId: ids[0] } })).toMatchObject({ status: 'SIMULATED', amountPaise: 100_000, automatic: false })
    await expect(queueReminders(s.db, s.actor, [ids[0]])).rejects.toThrow(/Already reminded/)
  })

  it('the daily job reminds only societies that turned it on, once in the gap', async () => {
    const on = await setup()
    const off = await setup()
    await on.db.society.update({ where: { id: on.society.id }, data: { autoReminders: true, reminderAfterDays: 3, reminderEveryDays: 15 } })
    expect(await runAutomaticReminders()).toEqual({ societies: 1, sent: 1 })
    expect(await runAutomaticReminders()).toEqual({ societies: 1, sent: 0 })
    expect(await runAutomaticReminders(addDays(new Date(), 1))).toEqual({ societies: 1, sent: 0 })
    expect(await off.db.paymentReminder.count()).toBe(0)
    // Two weeks and a day later it is due again
    await on.db.paymentReminder.updateMany({ data: { createdAt: addDays(new Date(), -15) } })
    expect((await runAutomaticReminders(addDays(new Date(), 2))).sent).toBe(1)
  })
})

describeDb('reports', () => {
  beforeEach(resetDb)

  it('every report loads, and saves as Excel', async () => {
    const s = await setup()
    await pay(s, 0, '412345678901')
    await setBooksStart(s.db, s.actor, addDays(today, -60))
    const society = await s.db.society.findUniqueOrThrow({ where: { id: s.society.id } })
    const query = { from: iso(addDays(today, -60)), to: iso(today) }
    const load = async (key: string) => (await loadReport(key, 'SECRETARY', { db: s.db, society }, query)).table
    const tables = await Promise.all(REPORTS.map((r) => load(r.key)))
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load((await reportsToExcel(society.name, tables)) as unknown as ArrayBuffer)
    expect(wb.worksheets).toHaveLength(REPORTS.length)

    expect(totalsOf(await load('collection'))).toMatchObject({ charges: 200_000, received: 100_000, UPI: 100_000 })
    expect((await load('dues-ageing')).rows).toHaveLength(1)
    expect(totalsOf(await load('dues-ageing'))).toMatchObject({ upTo30: 100_000, owes: 100_000 })
    expect(totalsOf(await load('member-balances'))).toEqual({ opening: 0, billed: 200_000, received: 100_000, closing: 100_000 })
    expect(totalsOf(await load('bill-register'))).toMatchObject({ h0: 200_000, bill: 200_000 })
  })

  it('balances carry over from one period to the next', async () => {
    const s = await setup()
    await s.db.unit.update({ where: { id: s.units[1].id }, data: { openingBalancePaise: 5_000 } })
    const society = await s.db.society.findUniqueOrThrow({ where: { id: s.society.id } })
    const at = async (from: Date, to: Date) => totalsOf((await loadReport('member-balances', 'AUDITOR', { db: s.db, society }, { from: iso(from), to: iso(to) })).table)!
    const [before, after] = [await at(utcDay(2020, 0, 1), addDays(today, -30)), await at(addDays(today, -29), today)]
    expect(before.closing).toBe(205_000)
    expect(after.opening).toBe(before.closing)
  })
})
