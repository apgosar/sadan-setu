import { z } from 'zod'
import { audit } from '@/lib/audit'
import { dayOf } from '@/lib/billing/periods'
import { transaction, type SocietyDb, type SocietyTx } from '@/lib/db'
import { fail } from '@/lib/errors'
import { needed, neededDay, oneOf, optText, type Actor } from '@/lib/fields'
import { formatDate } from '@/lib/format'
import { toPaise } from '@/lib/money'
import { ACCOUNT_TYPES, DEFAULT_CHART, isLasting, systemKeyOfPurpose } from './chart'
import { assertOpeningsUnlocked } from './lock'

/** Setting up and changing the chart of accounts, and locking a year. */

export const BooksSchema = z.object({ booksStartDate: neededDay('Enter the day the books start') })
export const LockSchema = z.object({ lockedTo: neededDay('Enter the last day to lock') })
const opening = z.preprocess((v) => (v === '' || v === null || v === undefined ? 0 : v), z.coerce.number({ message: 'Enter the opening balance as a number' }).min(-1e12).max(1e12)).transform(toPaise)
export const AccountSchema = z.object({
  name: needed('Enter the name of the account', 120), type: oneOf(ACCOUNT_TYPES.map((t) => t.value), 'Choose the kind of account'), heading: optText(80).transform((v) => v ?? ''),
  moneyKind: z.preprocess((v) => v || null, oneOf(['BANK', 'CASH'], 'Choose bank or cash').nullable()),
  /** Rupees; on its usual side: what an asset is worth, what a fund or a liability stands at. A minus is the other side */
  opening, isActive: z.boolean().default(true),
}).refine((a) => !a.moneyKind || a.type === 'ASSET', { message: 'A bank or cash account is an asset', path: ['type'] })
export const HeadAccountSchema = z.object({ headId: needed('Choose the bill head'), accountId: needed('Choose the account') })

/** Credit accounts are typed as positive and kept as negative */
const signed = (type: string, paise: number) => BigInt(type === 'ASSET' ? paise : -paise)

const log = (actor: Actor, entityType: string, entityId: string, action: string, newValues: unknown, oldValues?: unknown) => audit({ ...actor, entityType, entityId, action, newValues, oldValues })

/** Makes the usual accounts the first time; later it only moves the first day. */
export async function setBooksStart(db: SocietyDb, actor: Actor, start: Date) {
  const society = await db.society.findUniqueOrThrow({ where: { id: actor.societyId }, select: { booksStartDate: true } })
  if (start > dayOf(new Date())) throw fail('invalid', 'The books cannot start in the future')
  await assertOpeningsUnlocked(db, actor.societyId)
  const early = await db.voucher.findFirst({ where: { status: 'POSTED', voucherDate: { lt: start } }, orderBy: { voucherDate: 'asc' }, select: { number: true, voucherDate: true } })
  if (early) throw fail('conflict', `Voucher ${early.number} is dated ${formatDate(early.voucherDate)}, before that day`)
  await transaction(db, async (tx) => {
    const have = new Set((await tx.account.findMany({ select: { name: true, systemKey: true } })).flatMap((a) => [a.name, a.systemKey ?? '']))
    const missing = DEFAULT_CHART.map((a, i) => ({ ...a, sequence: i + 1 })).filter((a) => (a.systemKey ? !have.has(a.systemKey) : have.size === 0 && !have.has(a.name)))
    if (missing.length) await tx.account.createMany({ data: missing.map((a) => ({ societyId: actor.societyId, name: have.has(a.name) ? `${a.name} (app)` : a.name, type: a.type, heading: a.heading ?? '', systemKey: a.systemKey, moneyKind: a.moneyKind, sequence: a.sequence })) })
    await tx.society.update({ where: { id: actor.societyId }, data: { booksStartDate: start } })
  })
  await log(actor, 'books', actor.societyId, 'start date set', { booksStartDate: start }, { booksStartDate: society.booksStartDate })
}

type AccountInput = z.infer<typeof AccountSchema>
const auditable = (a: { name: string; type: string; heading: string; moneyKind: string | null; isActive: boolean; openingPaise: bigint }) => ({ name: a.name, type: a.type, heading: a.heading, moneyKind: a.moneyKind, isActive: a.isActive, openingPaise: Number(a.openingPaise) })

function accountData(input: AccountInput) {
  const { opening: paise, ...rest } = input
  if (paise && !isLasting(input.type)) throw fail('invalid', 'Income and expense accounts start the year from nil')
  return { ...rest, openingPaise: signed(input.type, paise) }
}

export async function createAccount(db: SocietyDb, actor: Actor, input: AccountInput) {
  const data = accountData(input)
  if (data.openingPaise) await assertOpeningsUnlocked(db, actor.societyId)
  const last = await db.account.aggregate({ _max: { sequence: true } })
  const row = await db.account.create({ data: { ...data, societyId: actor.societyId, sequence: (last._max.sequence ?? 0) + 1 } })
  await log(actor, 'account', row.id, 'created', auditable(row))
  return row
}

export async function updateAccount(db: SocietyDb, actor: Actor, id: string, input: AccountInput) {
  const old = await db.account.findUnique({ where: { id }, include: { _count: { select: { lines: true, heads: true } } } })
  if (!old) throw fail('notFound', 'Account not found')
  const data = accountData(input)
  if (old.systemKey) {
    if (data.type !== old.type || data.moneyKind !== old.moneyKind) throw fail('conflict', 'The app posts to this account by itself, so its kind cannot change')
    if (!data.isActive) throw fail('conflict', 'The app posts to this account by itself, so it stays in use')
    if (old.systemKey === 'MEMBERS') data.openingPaise = old.openingPaise // worked out from the units' own accounts
  } else if ((old._count.lines || old._count.heads) && (data.type !== old.type || data.moneyKind !== old.moneyKind)) throw fail('conflict', 'This account is already used, so its kind cannot change. Add a new account instead')
  if (data.openingPaise !== old.openingPaise) await assertOpeningsUnlocked(db, actor.societyId)
  const row = await db.account.update({ where: { id }, data })
  await log(actor, 'account', id, 'updated', auditable(row), auditable(old))
}

export async function deleteAccount(db: SocietyDb, actor: Actor, id: string) {
  const old = await db.account.findUnique({ where: { id }, include: { _count: { select: { lines: true, heads: true } } } })
  if (!old) throw fail('notFound', 'Account not found')
  if (old.systemKey || old._count.lines || old._count.heads || old.openingPaise) throw fail('conflict', 'This account is used in the books. Mark it as not in use instead')
  await db.account.delete({ where: { id } })
  await log(actor, 'account', id, 'deleted', undefined, auditable(old))
}

/** Bills in a locked year must keep going where they went */
async function lockedBills(db: SocietyDb, societyId: string, headId: string) {
  const { booksLockedTo } = await db.society.findUniqueOrThrow({ where: { id: societyId }, select: { booksLockedTo: true } })
  return booksLockedTo ? db.billLine.count({ where: { headId, bill: { status: 'ISSUED', billDate: { lte: booksLockedTo } } } }) : 0
}

export async function setHeadAccount(db: SocietyDb, actor: Actor, { headId, accountId }: z.infer<typeof HeadAccountSchema>) {
  const [head, account] = await Promise.all([db.billHead.findUnique({ where: { id: headId }, include: { account: { select: { name: true } } } }), db.account.findUnique({ where: { id: accountId } })])
  if (!head) throw fail('notFound', 'Bill head not found')
  if (!account || account.moneyKind || account.systemKey === 'MEMBERS' || !['INCOME', 'FUND', 'LIABILITY'].includes(account.type)) throw fail('invalid', 'Choose an income, fund or liability account')
  if (await lockedBills(db, actor.societyId, headId)) throw fail('conflict', 'Bills in a locked year use this head. Add a new bill head for the change')
  await db.billHead.update({ where: { id: headId }, data: { accountId } })
  await log(actor, 'billHead', headId, 'account changed', { name: head.name, account: account.name }, { account: head.account?.name ?? 'By its purpose' })
}

/** Writes down the account of every head that still follows its purpose, so a later change of purpose leaves the past alone */
async function fixHeadAccounts(tx: SocietyTx) {
  const [heads, accounts] = await Promise.all([tx.billHead.findMany({ where: { accountId: null }, select: { id: true, purpose: true } }), tx.account.findMany({ where: { systemKey: { not: null } }, select: { id: true, systemKey: true } })])
  for (const h of heads) await tx.billHead.update({ where: { id: h.id }, data: { accountId: accounts.find((a) => a.systemKey === systemKeyOfPurpose(h.purpose))!.id } })
}

export async function lockBooks(db: SocietyDb, actor: Actor, to: Date) {
  const s = await db.society.findUniqueOrThrow({ where: { id: actor.societyId }, select: { booksStartDate: true, booksLockedTo: true } })
  if (!s.booksStartDate) throw fail('conflict', 'Set up the accounts first')
  if (to < s.booksStartDate) throw fail('invalid', 'That is before the books start')
  if (to >= dayOf(new Date())) throw fail('invalid', 'Lock up to a day that has passed')
  const drafts = await db.billRun.findFirst({ where: { status: 'DRAFT', billDate: { lte: to } }, select: { label: true } })
  if (drafts) throw fail('conflict', `Issue or delete the draft bills for ${drafts.label} first`)
  await transaction(db, async (tx) => {
    await fixHeadAccounts(tx)
    await tx.society.update({ where: { id: actor.societyId }, data: { booksLockedTo: to } })
  })
  await log(actor, 'books', actor.societyId, 'locked', { booksLockedTo: to }, { booksLockedTo: s.booksLockedTo })
}

export async function unlockBooks(db: SocietyDb, actor: Actor) {
  const s = await db.society.findUniqueOrThrow({ where: { id: actor.societyId }, select: { booksLockedTo: true } })
  if (!s.booksLockedTo) throw fail('conflict', 'The books are not locked')
  await db.society.update({ where: { id: actor.societyId }, data: { booksLockedTo: null } })
  await log(actor, 'books', actor.societyId, 'unlocked', { booksLockedTo: null }, { booksLockedTo: s.booksLockedTo })
}
