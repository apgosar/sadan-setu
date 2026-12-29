import { beforeEach, expect, it } from 'vitest'
import { actOnAuditPoint, createAuditPoint } from '@/lib/accounts/audit-points'
import { balancesAt, loadBooks, surplusOf } from '@/lib/accounts/books'
import { AccountSchema, createAccount, deleteAccount, lockBooks, setBooksStart, setHeadAccount, unlockBooks, updateAccount } from '@/lib/accounts/manage'
import { cancelVoucher, createVoucher, VoucherSchema } from '@/lib/accounts/vouchers'
import { importStatement, unlinkedVouchers, updateBankEntry } from '@/lib/billing/bank'
import { PaymentSchema, recordPayment, setPaymentStatus } from '@/lib/billing/payments'
import { addDays, utcDay } from '@/lib/billing/periods'
import { createRun, issueRun } from '@/lib/billing/runs'
import { loadReport } from '@/lib/reports/registry'
import { totalsOf } from '@/lib/reports/table'
import { describeDb, resetDb, seedSociety } from './helpers/db'

const START = utcDay(2024, 3) // 1 April 2024
const iso = (d: Date) => d.toISOString().slice(0, 10)

/** Two units: ₹1,000 service charges and ₹200 sinking fund each, billed on 1 May 2024 */
async function setup() {
  const s = await seedSociety()
  const actor = { societyId: s.society.id, userId: s.user.id }
  await s.db.billHead.create({ data: { societyId: s.society.id, name: 'Service charges', purpose: 'SERVICE', method: 'FIXED', ratePaise: 100_000, sequence: 1 } })
  await s.db.billHead.create({ data: { societyId: s.society.id, name: 'Sinking fund', purpose: 'SINKING', method: 'FIXED', ratePaise: 20_000, sequence: 2 } })
  await setBooksStart(s.db, actor, START)
  const run = await createRun(s.db, actor, { periodStart: utcDay(2024, 4), billDate: utcDay(2024, 4), dueDate: utcDay(2024, 4, 15) })
  await issueRun(s.db, actor, run.id)
  const accounts = await s.db.account.findMany()
  const id = (name: string) => accounts.find((a) => a.name === name)!.id
  const books = async () => (await loadBooks(s.db, s.society.id))!
  const on = async (name: string, day: Date) => balancesAt(await books(), day).get(id(name))
  const voucher = (kind: string, day: Date, lines: [string, number][], extra = {}) => createVoucher(s.db, actor, VoucherSchema.parse({ kind, voucherDate: day, narration: 'Test', lines: lines.map(([name, rupees]) => ({ accountId: id(name), debit: Math.max(0, rupees), credit: Math.max(0, -rupees) })), ...extra }))
  const report = async (key: string, from: Date, to: Date, account?: string) => {
    const society = await s.db.society.findUniqueOrThrow({ where: { id: s.society.id } })
    return (await loadReport(key, 'AUDITOR', { db: s.db, society }, { from: iso(from), to: iso(to), account })).table
  }
  const pay = (unit: number, reference: string, day: Date, extra = {}) => recordPayment(s.db, actor, PaymentSchema.parse({ unitId: s.units[unit].id, amount: 1200, paidOn: day, mode: 'NEFT', reference, ...extra }))
  return { ...s, actor, id, on, voucher, report, pay, books }
}

describeDb('the society\'s books', () => {
  beforeEach(resetDb)

  it('works bills and payments into the right accounts, a bounced cheque both ways', async () => {
    const s = await setup()
    await s.pay(0, 'UTR0000001', utcDay(2024, 4, 5))
    const cheque = await s.pay(1, '123456', utcDay(2024, 4, 6), { mode: 'CHEQUE' })
    const may = utcDay(2024, 4, 7)
    expect(await s.on('Dues from members', may)).toBe(0)
    expect(await s.on('Bank account', may)).toBe(240_000)
    expect(await s.on('Service charges', may)).toBe(-200_000)
    expect(await s.on('Sinking fund', may)).toBe(-40_000)
    await setPaymentStatus(s.db, s.actor, cheque.id, { status: 'BOUNCED', date: utcDay(2024, 4, 10), reason: 'No funds' })
    expect(await s.on('Bank account', may)).toBe(240_000)
    expect(await s.on('Bank account', utcDay(2024, 4, 10))).toBe(120_000)
    expect(await s.on('Dues from members', utcDay(2024, 4, 10))).toBe(120_000)
  })

  it('takes what was billed and paid before the books start as members\' opening dues', async () => {
    const s = await setup()
    await s.db.unit.update({ where: { id: s.units[0].id }, data: { openingBalancePaise: 50_000 } })
    await s.pay(0, 'UTR0000001', utcDay(2024, 4, 5))
    const before = await s.on('Dues from members', utcDay(2024, 5))
    await setBooksStart(s.db, s.actor, utcDay(2024, 5))
    const b = await s.books()
    expect(b.entries).toHaveLength(0)
    expect(b.accounts.find((a) => a.systemKey === 'MEMBERS')!.openingPaise).toBe(before)
    expect(before).toBe(170_000)
  })

  it('refuses a voucher that does not agree or goes to the wrong accounts', async () => {
    const s = await setup()
    const day = utcDay(2024, 5)
    await expect(s.voucher('PAYMENT', day, [['Security', 100], ['Bank account', -90]])).rejects.toThrow(/differ by ₹10/)
    await expect(s.voucher('PAYMENT', day, [['Security', -100], ['Bank account', 100]])).rejects.toThrow(/goes out/)
    await expect(s.voucher('CONTRA', day, [['Security', 100], ['Bank account', -100]])).rejects.toThrow(/only between/)
    await expect(s.voucher('JOURNAL', day, [['Security', 100], ['Bank account', -100]])).rejects.toThrow(/does not touch/)
    await expect(s.voucher('RECEIPT', day, [['Bank account', 100], ['Dues from members', -100]])).rejects.toThrow(/only through bills/)
    await expect(s.voucher('PAYMENT', addDays(START, -1), [['Security', 100], ['Bank account', -100]])).rejects.toThrow(/start on/)
    const other = await setup()
    await expect(createVoucher(s.db, s.actor, VoucherSchema.parse({ kind: 'PAYMENT', voucherDate: day, narration: 'x', lines: [{ accountId: other.id('Security'), debit: 100 }, { accountId: s.id('Bank account'), credit: 100 }] }))).rejects.toThrow(/in use/)
  })

  it('statements agree with each other, across a year end too', async () => {
    const s = await setup()
    const open = (name: string, rupees: number) => { return s.db.account.findUniqueOrThrow({ where: { id: s.id(name) } }).then((a) => updateAccount(s.db, s.actor, a.id, AccountSchema.parse({ name, type: a.type, heading: a.heading, moneyKind: a.moneyKind, opening: rupees }))) }
    await open('Bank account', 5000)
    await open('Reserve fund', 4000)
    await s.pay(0, 'UTR0000001', utcDay(2024, 4, 5))
    expect((await s.voucher('PAYMENT', utcDay(2024, 6), [['Security', 700], ['TDS payable', -70], ['Bank account', -630]])).number).toBe('PV/24-25/0001')
    await s.voucher('CONTRA', utcDay(2024, 6), [['Cash in hand', 100], ['Bank account', -100]])
    await s.voucher('PAYMENT', utcDay(2025, 4), [['Security', 300], ['Bank account', -300]])

    // Debit openings are 1,000 more: shown, not hidden
    expect((await s.books()).differencePaise).toBe(100_000)
    const [yearEnd, next] = [utcDay(2025, 2, 31), utcDay(2025, 5)]
    for (const day of [yearEnd, next]) {
      const tb = totalsOf(await s.report('trial-balance', START, day))!
      expect(tb.debit).toBe(tb.credit)
      const sheet = (await s.report('balance-sheet', START, day)).rows.filter((r) => r.kind === 'subtotal').map((r) => r.cells.amount)
      expect(sheet[0]).toBe(sheet[1])
    }
    // 2,000 earned, 700 spent in the first year; the next starts from nil
    const first = balancesAt(await s.books(), yearEnd)
    expect(surplusOf(await s.books(), first)).toBe(130_000)
    expect(await s.on('Income and expenditure account', next)).toBe(-130_000)
    expect(await s.on('Security', next)).toBe(30_000)
    const ie = await s.report('income-expenditure', utcDay(2025, 3), utcDay(2026, 2, 31))
    expect(ie.rows.at(-1)!.cells).toMatchObject({ item: 'Excess of expenditure over income', amount: 30_000, last: 130_000 })

    // Receipts and payments: both sides come to the same
    for (const [from, to] of [[START, yearEnd], [utcDay(2025, 3), next]] as const) {
      const rp = (await s.report('receipts-payments', from, to)).rows.filter((r) => r.kind === 'subtotal').map((r) => r.cells.amount)
      expect(rp[0]).toBe(rp[1])
    }
    // The ledger ends where the trial balance stands, and an expense starts the new year from nil
    const bank = await s.report('ledger', utcDay(2025, 3), next, s.id('Bank account'))
    expect(bank.rows.at(-1)!.cells.balance).toBe(await s.on('Bank account', next))
    const security = await s.report('ledger', START, next, s.id('Security'))
    expect(security.rows.map((r) => r.cells.balance)).toEqual([0, 70_000, 30_000])
    const surplus = await s.report('ledger', utcDay(2025, 3), next, s.id('Income and expenditure account'))
    expect(surplus.rows[0].cells).toMatchObject({ balance: 130_000, side: 'Cr' })
  })

  it('ties vouchers to the bank statement, and reconciles the two', async () => {
    const s = await setup()
    await s.pay(0, 'UTR0000001', utcDay(2024, 4, 5))
    await importStatement(s.db, s.actor, Buffer.from('Date,Narration,Ref No,Withdrawal,Deposit\n2024-05-05,NEFT,UTR0000001,,1200\n2024-05-08,GUARDS,,700,\n2024-05-09,CHARGES,,18,\n2024-05-30,INTEREST,,,40'))
    const [guards, charges] = await s.db.bankEntry.findMany({ where: { amountPaise: { lt: 0 } }, orderBy: { entryDate: 'asc' } })
    await expect(s.voucher('PAYMENT', utcDay(2024, 4, 8), [['Security', 650], ['Bank account', -650]], { bankEntryId: guards.id })).rejects.toThrow(/₹700/)
    const v = await s.voucher('PAYMENT', utcDay(2024, 4, 8), [['Security', 700], ['Bank account', -700]], { bankEntryId: guards.id })
    expect(await s.db.bankEntry.findUnique({ where: { id: guards.id } })).toMatchObject({ status: 'MATCHED', voucherId: v.id })
    const own = await s.voucher('PAYMENT', utcDay(2024, 4, 9), [['Bank charges', 18], ['Bank account', -18]])
    expect((await unlinkedVouchers(s.db)).map((x) => x.id)).toEqual([own.id])
    await updateBankEntry(s.db, s.actor, charges.id, { action: 'matchVoucher', voucherId: own.id })
    await s.voucher('PAYMENT', utcDay(2024, 4, 20), [['Water', 300], ['Bank account', -300]]) // cheque not cleared yet

    const table = await s.report('bank-reconciliation', START, utcDay(2024, 4, 31))
    expect(table.rows[0].cells.amount).toBe(18_200)
    expect(table.rows.at(-1)!.cells.amount).toBe(52_200) // 1200 - 700 - 18 + 40, as the bank has it

    await cancelVoucher(s.db, s.actor, v.id, 'Wrong account')
    expect(await s.db.bankEntry.findUnique({ where: { id: guards.id } })).toMatchObject({ status: 'UNMATCHED', voucherId: null })
    expect(await s.on('Security', utcDay(2024, 5))).toBe(0)
    await expect(cancelVoucher(s.db, s.actor, v.id, 'Again')).rejects.toThrow(/already cancelled/)
  })

  it('a locked year cannot change by any way in', async () => {
    const s = await setup()
    const paid = await s.pay(0, 'UTR0000001', utcDay(2024, 4, 5))
    const v = await s.voucher('PAYMENT', utcDay(2024, 5), [['Security', 100], ['Bank account', -100]])
    const end = utcDay(2025, 2, 31)
    await lockBooks(s.db, s.actor, end)
    await expect(s.voucher('PAYMENT', end, [['Security', 100], ['Bank account', -100]])).rejects.toThrow(/locked up to 31\/03\/2025/)
    await expect(cancelVoucher(s.db, s.actor, v.id, 'Mistake')).rejects.toThrow(/locked/)
    await expect(s.pay(1, 'UTR0000002', end)).rejects.toThrow(/locked/)
    await expect(setPaymentStatus(s.db, s.actor, paid.id, { status: 'REVERSED', date: utcDay(2024, 5), reason: 'Mistake' })).rejects.toThrow(/locked/)
    await expect(createRun(s.db, s.actor, { periodStart: utcDay(2024, 5), billDate: utcDay(2024, 5), dueDate: utcDay(2024, 5, 15) })).rejects.toThrow(/locked/)
    await expect(setBooksStart(s.db, s.actor, utcDay(2023, 3))).rejects.toThrow(/locked/)
    const bank = AccountSchema.parse({ name: 'Bank account', type: 'ASSET', moneyKind: 'BANK', opening: 5 })
    await expect(updateAccount(s.db, s.actor, s.id('Bank account'), bank)).rejects.toThrow(/locked/)
    // Where billed charges went is fixed as well, even if the head's purpose changes later
    const head = await s.db.billHead.findFirstOrThrow({ where: { name: 'Sinking fund' } })
    await expect(setHeadAccount(s.db, s.actor, { headId: head.id, accountId: s.id('Other income') })).rejects.toThrow(/locked year/)
    await s.db.billHead.update({ where: { id: head.id }, data: { purpose: 'OTHER' } })
    expect(await s.on('Sinking fund', end)).toBe(-40_000)
    // A payment of the locked year can still bounce now
    await setPaymentStatus(s.db, s.actor, paid.id, { status: 'REVERSED', date: utcDay(2025, 4), reason: 'Mistake' })
    expect(await s.on('Dues from members', end)).toBe(120_000)
    await unlockBooks(s.db, s.actor)
    await s.voucher('PAYMENT', end, [['Security', 100], ['Bank account', -100]])
  })

  it('protects the accounts the app uses', async () => {
    const s = await setup()
    await expect(deleteAccount(s.db, s.actor, s.id('Bank account'))).rejects.toThrow(/used in the books/)
    await expect(updateAccount(s.db, s.actor, s.id('Bank account'), AccountSchema.parse({ name: 'HDFC', type: 'EXPENSE' }))).rejects.toThrow(/kind cannot change/)
    await updateAccount(s.db, s.actor, s.id('Bank account'), AccountSchema.parse({ name: 'HDFC savings', type: 'ASSET', moneyKind: 'BANK' }))
    const mine = await createAccount(s.db, s.actor, AccountSchema.parse({ name: 'Festival expenses', type: 'EXPENSE' }))
    await deleteAccount(s.db, s.actor, mine.id)
    // Setting the start again adds no second set
    const count = await s.db.account.count()
    await setBooksStart(s.db, s.actor, utcDay(2024, 2))
    expect(await s.db.account.count()).toBe(count)
  })

  it('lets the auditor raise and close points, and only the committee answer', async () => {
    const s = await setup()
    const p = await createAuditPoint(s.db, s.actor, { year: '24-25', title: 'No bill for painting', details: null })
    await expect(actOnAuditPoint(s.db, s.actor, p.id, { action: 'reply', reply: 'Here' }, false)).rejects.toThrow()
    await actOnAuditPoint(s.db, s.actor, p.id, { action: 'reply', reply: 'Uploaded' }, true)
    await actOnAuditPoint(s.db, s.actor, p.id, { action: 'close' }, false)
    await expect(actOnAuditPoint(s.db, s.actor, p.id, { action: 'reply', reply: 'More' }, true)).rejects.toThrow(/closed/)
    await actOnAuditPoint(s.db, s.actor, p.id, { action: 'reopen' }, false)
    expect(await s.db.auditPoint.findUnique({ where: { id: p.id } })).toMatchObject({ status: 'ANSWERED' })
    const other = await setup()
    await expect(actOnAuditPoint(other.db, other.actor, p.id, { action: 'close' }, false)).rejects.toThrow(/not found/)
  })
})
