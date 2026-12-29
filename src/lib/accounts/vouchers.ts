import { z } from 'zod'
import { audit } from '@/lib/audit'
import { dayOf, financialYear } from '@/lib/billing/periods'
import { transaction, type SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { needed, neededDay, oneOf, optText, type Actor } from '@/lib/fields'
import { formatDate, formatPaise } from '@/lib/format'
import { toPaise } from '@/lib/money'
import { formatSerial, nextNumber } from '@/lib/numbering'
import { VOUCHER_KINDS } from '@/lib/status'
import { assertUnlocked } from './lock'

/** Vouchers: what a person enters in the books. Once made, a voucher is not changed: it is cancelled and made again. */

const rupees = z.preprocess((v) => (v === '' || v === null || v === undefined ? 0 : v), z.coerce.number({ message: 'Each amount must be a number' }).min(0, 'Amounts cannot be minus').max(1e11, 'An amount is too large')).transform(toPaise)
export const VoucherSchema = z.object({
  kind: oneOf(VOUCHER_KINDS.map((k) => k.value), 'Choose the kind of voucher'),
  voucherDate: neededDay('Enter the date'), party: optText(160), reference: optText(60), narration: needed('Say what it is for', 500),
  lines: z.array(z.object({ accountId: needed('Choose the account on every line'), debit: rupees, credit: rupees })).min(2, 'Enter at least two accounts').max(60, 'A voucher can have at most 60 lines'),
  /** The line of the bank statement it records */
  bankEntryId: optText(),
}).refine((v) => v.voucherDate <= dayOf(new Date()), { message: 'The date cannot be in the future', path: ['voucherDate'] })
export const CancelVoucherSchema = z.object({ cancelReason: needed('Say why it is cancelled', 300) })

export async function createVoucher(db: SocietyDb, actor: Actor, input: z.infer<typeof VoucherSchema>) {
  const society = await db.society.findUniqueOrThrow({ where: { id: actor.societyId }, select: { booksStartDate: true } })
  if (!society.booksStartDate) throw fail('conflict', 'Set up the accounts first, on the Accounts page')
  if (input.voucherDate < society.booksStartDate) throw fail('invalid', `The books start on ${formatDate(society.booksStartDate)}`)
  await assertUnlocked(db, actor.societyId, input.voucherDate)

  const lines = input.lines.filter((l) => l.debit || l.credit).map((l) => ({ accountId: l.accountId, amountPaise: l.debit - l.credit, both: !!l.debit && !!l.credit }))
  if (lines.some((l) => l.both)) throw fail('invalid', 'Enter each line as a debit or a credit, not both')
  if (lines.length < 2) throw fail('invalid', 'Enter the amounts')
  if (new Set(lines.map((l) => l.accountId)).size !== lines.length) throw fail('invalid', 'An account is entered twice. Add its amounts together')
  const off = lines.reduce((s, l) => s + l.amountPaise, 0)
  if (off !== 0) throw fail('invalid', `Debits and credits differ by ${formatPaise(Math.abs(off))}`)
  const accounts = new Map((await db.account.findMany({ where: { id: { in: lines.map((l) => l.accountId) } } })).map((a) => [a.id, a]))
  const of = (l: { accountId: string }) => {
    const a = accounts.get(l.accountId)
    if (!a || !a.isActive) throw fail('invalid', 'Choose an account that is in use')
    if (a.systemKey === 'MEMBERS') throw fail('invalid', 'Members\' dues change only through bills and payments')
    return a
  }
  const money = lines.filter((l) => of(l).moneyKind)
  const moneyMoved = money.reduce((s, l) => s + l.amountPaise, 0)
  if (input.kind === 'PAYMENT' && moneyMoved >= 0) throw fail('invalid', 'A payment goes out of a bank or cash account')
  if (input.kind === 'RECEIPT' && moneyMoved <= 0) throw fail('invalid', 'A receipt comes into a bank or cash account')
  if (input.kind === 'CONTRA' && money.length !== lines.length) throw fail('invalid', 'A transfer is only between bank and cash accounts')
  if (input.kind === 'JOURNAL' && money.length) throw fail('invalid', 'An adjustment does not touch bank or cash. Use a payment or a receipt')

  if (input.bankEntryId) {
    const entry = await db.bankEntry.findUnique({ where: { id: input.bankEntryId } })
    if (!entry) throw fail('notFound', 'Bank entry not found')
    const bank = lines.filter((l) => of(l).moneyKind === 'BANK').reduce((s, l) => s + l.amountPaise, 0)
    if (BigInt(bank) !== entry.amountPaise) throw fail('invalid', `The bank entry is of ${formatPaise(Math.abs(Number(entry.amountPaise)))}, so the bank account must move by the same amount`)
  }

  const fy = financialYear(input.voucherDate)
  const prefix = VOUCHER_KINDS.find((k) => k.value === input.kind)!.prefix
  const voucher = await transaction(db, async (tx) => {
    const n = await nextNumber(tx, actor.societyId, `voucher:${prefix}:${fy}`)
    const v = await tx.voucher.create({ data: { societyId: actor.societyId, kind: input.kind, number: formatSerial(`${prefix}/${fy}`, n, 4, '/'), voucherDate: input.voucherDate, party: input.party, reference: input.reference, narration: input.narration, createdById: actor.userId } })
    await tx.voucherLine.createMany({ data: lines.map((l, i) => ({ societyId: actor.societyId, voucherId: v.id, accountId: l.accountId, amountPaise: BigInt(l.amountPaise), sequence: i })) })
    if (input.bankEntryId) {
      const { count } = await tx.bankEntry.updateMany({ where: { id: input.bankEntryId, status: 'UNMATCHED' }, data: { status: 'MATCHED', voucherId: v.id } })
      if (!count) throw fail('conflict', 'This bank entry is already matched. Reload the page')
    }
    return v
  })
  await audit({ ...actor, entityType: 'voucher', entityId: voucher.id, action: 'created', newValues: { number: voucher.number, voucherDate: input.voucherDate, party: input.party, narration: input.narration, lines: lines.map((l) => ({ name: accounts.get(l.accountId)!.name, amountPaise: l.amountPaise })) } })
  return voucher
}

export async function cancelVoucher(db: SocietyDb, actor: Actor, id: string, cancelReason: string) {
  const v = await db.voucher.findUnique({ where: { id } })
  if (!v) throw fail('notFound', 'Voucher not found')
  await assertUnlocked(db, actor.societyId, v.voucherDate)
  await transaction(db, async (tx) => {
    const { count } = await tx.voucher.updateMany({ where: { id, status: 'POSTED' }, data: { status: 'CANCELLED', cancelReason } })
    if (!count) throw fail('conflict', 'This voucher is already cancelled')
    await tx.bankEntry.updateMany({ where: { voucherId: id }, data: { voucherId: null, status: 'UNMATCHED' } })
  })
  await audit({ ...actor, entityType: 'voucher', entityId: id, action: 'cancelled', newValues: { number: v.number, reason: cancelReason } })
}
