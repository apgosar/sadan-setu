import crypto from 'crypto'
import { z } from 'zod'
import { audit } from '@/lib/audit'
import { transaction, type SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { parseDate } from '@/lib/record-kinds'
import { readRows } from '@/lib/sheet'
import type { PaymentMode } from '@/lib/status'
import { daysBetween } from './periods'

/**
 * The bank statement, matched with the payments recorded in the app. The bank's Excel or CSV file is loaded, each line
 * once however often the file is loaded, and money received is matched with a payment by itself only when both the
 * amount and the reference (UTR, transaction id or cheque number) agree. Anything less certain is a suggestion that a
 * person confirms.
 */

interface Actor { societyId: string; userId: string }

export interface StatementLine { date: Date; narration: string; reference: string | null; amountPaise: number }

// ── Reading the file ────────────────────────────────────────────────────────

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
type Column = 'date' | 'narration' | 'reference' | 'credit' | 'debit' | 'amount' | 'type'
/** How banks head their columns; the first pattern that fits a heading decides, so "Value date" does not beat "Date". */
const HEADINGS: [Column, RegExp][] = [
  ['date', /^(txn|tran|transaction|posting|post|book|entry)?date$/],
  ['narration', /^(narration|description|particulars|details|remarks|transaction(remarks|details|particulars|description)|naration)$/],
  ['reference', /^(chqrefno|chqref(erence)?(no|number)?|refno(chequeno)?|chequeno|cheque(ref)?(no|number)|chqno|reference(no|number)?|ref(no|number)?|utr(no|number)?|instrumentno|tranid|transactionid|refnochequeno|chequerefno)$/],
  ['credit', /^(credit|deposit|deposits|cr)(amt|amount)?(inr|rs)?$/],
  ['debit', /^(debit|withdrawal|withdrawals|dr)(amt|amount)?(inr|rs)?$/],
  ['amount', /^(transaction|txn)?amount(inr|rs)?$/],
  ['type', /^(drcr|crdr|type|transactiontype|debitcredit|creditdebit)$/],
]
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** Dates as Indian banks print them: 05/04/2026, 05-04-26, 05 Apr 2026, 05-Apr-26, 2026-04-05 (with or without a time) */
export function bankDate(text: string): Date | null {
  const s = text.trim().replace(/\s+\d{1,2}:\d{2}.*$/, '')
  const named = s.match(/^(\d{1,2})[\s/.-]([A-Za-z]{3})[A-Za-z]*[\s/.,-]+(\d{2}|\d{4})$/)
  const short = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2})$/)
  if (named) {
    const month = MONTHS.indexOf(named[2].toLowerCase()) + 1
    return month ? parseDate(`${named[1]}/${month}/${named[3].length === 2 ? `20${named[3]}` : named[3]}`) : null
  }
  return parseDate(short ? `${short[1]}/${short[2]}/20${short[3]}` : s)
}

/** "1,23,456.50 Cr" → paise, with the sign it carries when it says Dr or Cr */
function amountOf(text: string): { paise: number; sign: 1 | -1 | 0 } | null {
  const s = text.replace(/[₹,\s]|rs\.?|inr/gi, '')
  const m = s.match(/^([+-]?)\(?(\d+(?:\.\d+)?)\)?(cr|dr)?\.?$/i)
  if (!m) return null
  const paise = Math.round(Number(m[2]) * 100)
  const sign = m[3] ? (/cr/i.test(m[3]) ? 1 : -1) : m[1] === '-' || s.startsWith('(') ? -1 : 0
  return { paise, sign }
}

/** The statement's lines. Rows above the headings, blank rows and totals below are passed over; `skipped` counts rows with a date but no usable amount. */
export function parseStatement(rows: string[][]): { lines: StatementLine[]; skipped: number } {
  let header = -1
  let columns = new Map<Column, number>()
  for (let r = 0; r < Math.min(rows.length, 40); r++) {
    const found = new Map<Column, number>()
    rows[r].forEach((cell, i) => {
      const hit = HEADINGS.find(([key, pattern]) => !found.has(key) && pattern.test(norm(cell)))
      if (hit) found.set(hit[0], i)
    })
    if (found.size > columns.size) { columns = found; header = r }
  }
  if (!columns.has('date') || !(columns.has('credit') || columns.has('amount'))) {
    throw fail('invalid', 'The file needs headings for the date, the description and the deposits (or the amount). Download the statement from the bank again as Excel or CSV')
  }
  const lines: StatementLine[] = []
  let skipped = 0
  for (const row of rows.slice(header + 1)) {
    const cell = (c: Column) => (columns.has(c) ? (row[columns.get(c)!] ?? '').trim() : '')
    const date = bankDate(cell('date'))
    if (!date) {
      // A long description runs on to rows of its own in some banks' files
      if (lines.length > 0 && !cell('date') && cell('narration') && !cell('credit') && !cell('debit') && !cell('amount')) lines[lines.length - 1].narration += ` ${cell('narration')}`
      continue
    }
    const credit = amountOf(cell('credit'))
    const debit = amountOf(cell('debit'))
    const single = amountOf(cell('amount'))
    let paise = 0
    if (credit?.paise) paise = credit.paise
    else if (debit?.paise) paise = -debit.paise
    else if (single?.paise) {
      const type = cell('type').toLowerCase()
      const out = type ? /^(d|w)/.test(type) : single.sign === -1
      paise = out ? -single.paise : single.paise
    }
    if (!paise) { skipped += 1; continue }
    const reference = cell('reference').replace(/^['0]+$/, '').replace(/^'/, '')
    lines.push({ date, narration: cell('narration').slice(0, 500), reference: reference.slice(0, 60) || null, amountPaise: paise })
  }
  if (lines.length === 0) throw fail('invalid', 'No transactions were found in the file')
  return { lines, skipped }
}

// ── What a line says ────────────────────────────────────────────────────────

export function modeOf(narration: string): PaymentMode {
  const n = narration.toUpperCase()
  if (/\bUPI\b|UPI[/-]/.test(n)) return 'UPI'
  if (/\bIMPS\b|IMPS[/-]|\bMMT\b/.test(n)) return 'IMPS'
  if (/NEFT|RTGS/.test(n)) return 'NEFT'
  if (/CHQ|CHEQUE|\bCTS\b|\bCLG\b|CLEARING|MICR/.test(n)) return 'CHEQUE'
  if (/\bCASH\b|\bCDM\b/.test(n)) return 'CASH'
  return 'OTHER'
}

/** The UTR, UPI transaction id or cheque number in a line: from the reference column when it is one, else from the text */
export function referenceOf(line: Pick<StatementLine, 'narration' | 'reference'>): string | null {
  const own = line.reference?.replace(/\s+/g, '').toUpperCase() ?? ''
  if (/^[A-Z0-9]{6,}$/.test(own) && /\d{6}/.test(own)) return own.replace(/^0+(?=\d{12}$)/, '')
  const text = line.narration.toUpperCase()
  return text.match(/\b[A-Z]{4}[A-Z0-9]\d{8,17}\b/)?.[0] ?? text.match(/(?<!\d)\d{12}(?!\d)/)?.[0] ?? (modeOf(text) === 'CHEQUE' ? text.match(/(?<!\d)\d{6}(?!\d)/)?.[0] ?? null : null)
}

/** Whether a payment's reference is in the line, whatever the spaces, dashes or leading zeros. At least 6 characters, so "12" matches nothing. */
export function hasReference(line: Pick<StatementLine, 'narration' | 'reference'>, reference: string | null): boolean {
  const wanted = (reference ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, '')
  if (wanted.length < 6) return false
  // Whole tokens: 412345 must not match inside a longer number
  const tokens = `${line.reference ?? ''} ${line.narration}`.toUpperCase().split(/[^A-Z0-9]+/).map((t) => t.replace(/^0+/, ''))
  return tokens.includes(wanted)
}

export interface PaymentForMatch { id: string; amountPaise: number; paidOn: Date | string; reference: string | null; mode: string }

/** Payments that may be this line: the same amount, paid up to 3 days after it or 10 days before it (cheques take time to clear) */
export const likelyPayments = <P extends PaymentForMatch>(line: Pick<StatementLine, 'date' | 'amountPaise'>, payments: P[]): P[] =>
  payments
    .filter((p) => p.amountPaise === line.amountPaise && p.mode !== 'CASH')
    .filter((p) => { const days = daysBetween(new Date(p.paidOn), line.date); return days >= -3 && days <= 10 })

const fingerprints = (lines: StatementLine[]) => {
  const seen = new Map<string, number>()
  return lines.map((l) => {
    const key = [l.date.toISOString().slice(0, 10), l.amountPaise, l.narration.replace(/\s+/g, ' ').toUpperCase(), l.reference ?? ''].join('|')
    // Two identical lines on one day are two entries: they are counted, so each has its own fingerprint in every file
    const n = (seen.get(key) ?? 0) + 1
    seen.set(key, n)
    return crypto.createHash('sha256').update(`${key}|${n}`).digest('hex')
  })
}

// ── Loading and matching ────────────────────────────────────────────────────

/** Recorded payments that have no line of the statement yet */
export const unlinkedPayments = (db: SocietyDb) => db.payment.findMany({
  where: { status: 'RECORDED', bankEntry: { is: null } }, orderBy: { paidOn: 'desc' }, take: 2000,
  select: { id: true, amountPaise: true, paidOn: true, reference: true, mode: true, receiptNo: true, payerName: true, unit: { select: { unitNumber: true } } },
})

const VOUCHER_FOR_MATCH = { lines: { select: { amountPaise: true, account: { select: { moneyKind: true } } } }, bankEntry: { select: { id: true } } } as const
/** What a voucher adds to the bank accounts (minus: money out) */
const bankMove = (v: { lines: { amountPaise: bigint; account: { moneyKind: string | null } }[] }) => v.lines.filter((l) => l.account.moneyKind === 'BANK').reduce((s, l) => s + l.amountPaise, BigInt(0))
/** Vouchers through the bank that have no line of the statement yet */
export const unlinkedVouchers = async (db: SocietyDb) => (await db.voucher.findMany({ where: { status: 'POSTED', bankEntry: { is: null }, kind: { not: 'JOURNAL' } }, orderBy: { voucherDate: 'desc' }, take: 2000, include: VOUCHER_FOR_MATCH }))
  .map((v) => ({ id: v.id, number: v.number, party: v.party, paidOn: v.voucherDate, amountPaise: Number(bankMove(v)), reference: v.reference, mode: 'OTHER' })).filter((v) => v.amountPaise)

/** Matches every unmatched receipt whose amount and reference are those of exactly one payment. Returns how many. */
export async function autoMatch(db: SocietyDb): Promise<number> {
  const [entries, payments] = await Promise.all([
    db.bankEntry.findMany({ where: { status: 'UNMATCHED', amountPaise: { gt: 0 } }, orderBy: { entryDate: 'asc' } }),
    unlinkedPayments(db),
  ])
  const free = new Map(payments.map((p) => [p.id, p]))
  let matched = 0
  for (const e of entries) {
    const hits = [...free.values()].filter((p) => BigInt(p.amountPaise) === e.amountPaise && hasReference(e, p.reference))
    if (hits.length !== 1) continue
    await db.bankEntry.update({ where: { id: e.id }, data: { status: 'MATCHED', paymentId: hits[0].id } })
    free.delete(hits[0].id)
    matched += 1
  }
  return matched
}

export async function importStatement(db: SocietyDb, actor: Actor, buffer: Buffer) {
  const { lines, skipped } = parseStatement(await readRows(buffer))
  if (lines.length > 5000) throw fail('invalid', 'The file has more than 5,000 transactions. Load a shorter period at a time')
  const prints = fingerprints(lines)
  const { count: added } = await db.bankEntry.createMany({
    data: lines.map((l, i) => ({ societyId: actor.societyId, entryDate: l.date, narration: l.narration, reference: l.reference, amountPaise: BigInt(l.amountPaise), fingerprint: prints[i] })),
    skipDuplicates: true,
  })
  const matched = await autoMatch(db)
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'bankEntry', entityId: actor.societyId, action: 'loaded from the statement', newValues: { transactions: added, alreadyLoaded: lines.length - added, matched } })
  return { added, already: lines.length - added, matched, skipped }
}

export const BankEntryActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('match'), paymentId: z.string().min(1, 'Choose the payment') }),
  z.object({ action: z.literal('matchVoucher'), voucherId: z.string().min(1, 'Choose the voucher') }),
  z.object({ action: z.literal('ignore'), note: z.string().trim().min(3, 'Say what this entry is').max(200, 'Keep the note to 200 characters') }),
  z.object({ action: z.literal('undo') }),
])

/** Match a line with a payment already recorded, set it aside (bank interest, a deposit from someone else), or undo either. */
export async function updateBankEntry(db: SocietyDb, actor: Actor, id: string, input: z.infer<typeof BankEntryActionSchema>) {
  const entry = await db.bankEntry.findUnique({ where: { id } })
  if (!entry) throw fail('notFound', 'Bank entry not found')
  const done = await transaction(db, async (tx) => {
    if (input.action === 'undo') return tx.bankEntry.update({ where: { id }, data: { status: 'UNMATCHED', paymentId: null, voucherId: null, note: null } })
    if (entry.status !== 'UNMATCHED') throw fail('conflict', 'This bank entry is already dealt with. Reload the page')
    if (input.action === 'ignore') return tx.bankEntry.update({ where: { id }, data: { status: 'IGNORED', note: input.note } })
    if (input.action === 'matchVoucher') {
      const v = await tx.voucher.findUnique({ where: { id: input.voucherId }, include: VOUCHER_FOR_MATCH })
      if (!v || v.status !== 'POSTED') throw fail('invalid', 'Choose a voucher that is in the books')
      if (v.bankEntry) throw fail('conflict', 'That voucher is already matched with another bank entry')
      if (bankMove(v) !== entry.amountPaise) throw fail('invalid', 'The voucher and the bank entry are of different amounts')
      return tx.bankEntry.update({ where: { id }, data: { status: 'MATCHED', voucherId: v.id } })
    }
    const payment = await tx.payment.findUnique({ where: { id: input.paymentId }, include: { bankEntry: { select: { id: true } } } })
    if (!payment || payment.status !== 'RECORDED') throw fail('invalid', 'Choose a recorded payment of this society')
    if (payment.bankEntry) throw fail('conflict', 'That payment is already matched with another bank entry')
    if (BigInt(payment.amountPaise) !== entry.amountPaise) throw fail('invalid', 'The payment and the bank entry are of different amounts')
    return tx.bankEntry.update({ where: { id }, data: { status: 'MATCHED', paymentId: payment.id } })
  })
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'bankEntry', entityId: id, action: input.action === 'undo' ? 'put back to match' : input.action === 'ignore' ? 'set aside' : 'matched', oldValues: { status: entry.status, note: entry.note }, newValues: { status: done.status, note: done.note } })
  return done
}
