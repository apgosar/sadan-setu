import crypto from 'crypto'
import { z } from 'zod'
import type { SocietyDb } from '@/lib/db'
import { ALLOWED, sniff } from '@/lib/documents'
import { fail } from '@/lib/errors'
import { logger } from '@/lib/logger'
import { uploadFile } from '@/lib/storage'
import { PAYMENT_MODE_VALUES } from '@/lib/status'

/**
 * Reading a payment from a photo: a UPI screenshot, a bank transfer confirmation or a cheque. The photo is stored first
 * (it is kept with the payment as proof), then Google Gemini reads the amount, date, reference, bank and payer, and the
 * form is filled in for the treasurer to check. Nothing is saved as a payment until they confirm.
 *
 * Settings: GEMINI_API_KEY (without it the photo is still kept, and the form is filled in by hand), GEMINI_MODEL.
 */

export const MAX_PROOF_BYTES = 10 * 1024 * 1024
const DEFAULT_MODEL = 'gemini-2.5-flash'
const TIMEOUT_MS = 45_000

export const readingConfigured = () => !!process.env.GEMINI_API_KEY?.trim()

/** Where a society's payment proofs are kept; a proof token from the browser must point inside it. */
const proofFolder = (societyId: string) => `societies/${societyId}/payments`
export const isOwnProof = (societyId: string, key: string) => key.startsWith(`${proofFolder(societyId)}/`) && !key.includes('..')

export async function storePaymentProof(societyId: string, file: File) {
  if (file.size === 0) throw fail('invalid', 'Choose a photo of the payment')
  if (file.size > MAX_PROOF_BYTES) throw fail('invalid', 'The photo is larger than 10 MB. Take it again at a lower resolution')
  const buffer = Buffer.from(await file.arrayBuffer())
  const mimeType = sniff(buffer)
  if (!mimeType || !ALLOWED[mimeType]) throw fail('invalid', 'Upload a photo (JPG, PNG, WebP or HEIC) or a PDF')
  const fileName = `${crypto.randomUUID()}.${ALLOWED[mimeType]}`
  await uploadFile({ buffer, mimeType, folder: proofFolder(societyId), fileName })
  return { key: `${proofFolder(societyId)}/${fileName}`, mimeType, buffer }
}

/** What was read, every field optional: the treasurer fills in or corrects the rest. */
export const ReadingSchema = z.object({
  amount: z.number().positive().nullable().catch(null),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().catch(null),
  mode: z.enum(PAYMENT_MODE_VALUES).nullable().catch(null),
  reference: z.string().trim().max(60).nullable().catch(null),
  bankName: z.string().trim().max(80).nullable().catch(null),
  payerName: z.string().trim().max(120).nullable().catch(null),
  payeeName: z.string().trim().max(120).nullable().catch(null),
  /** UPI and transfers: SUCCESS, FAILED or PENDING as shown on the screen */
  status: z.enum(['SUCCESS', 'FAILED', 'PENDING']).nullable().catch(null),
  confidence: z.number().min(0).max(1).nullable().catch(null),
})
export type PaymentReading = z.infer<typeof ReadingSchema>

const PROMPT = `This image is proof of a payment made to a co-operative housing society in India: a UPI app screenshot, a bank transfer (NEFT / IMPS / RTGS) confirmation, or a photo of a cheque.
Read it and answer in JSON with these fields, using null for anything you cannot see clearly. Never guess.
- amount: the amount paid in rupees, as a number (for a cheque, the amount in figures, checked against the words).
- date: the date of the payment as YYYY-MM-DD (for a cheque, the date written on it). Dates in India are written day first.
- mode: UPI, NEFT, IMPS, CHEQUE, CASH or OTHER (RTGS counts as NEFT).
- reference: for UPI the UPI transaction id or UTR (usually 12 digits), not an order or merchant id; for a transfer the UTR; for a cheque the 6-digit cheque number printed at the bottom left.
- bankName: the payer's bank (for a cheque, the bank the cheque is drawn on).
- payerName: who paid (the sender, or the account holder printed on the cheque).
- payeeName: who was paid.
- status: SUCCESS, FAILED or PENDING as the screen shows it; null for a cheque.
- confidence: from 0 to 1, how sure you are of the amount, date and reference together.`

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    amount: { type: 'NUMBER', nullable: true },
    date: { type: 'STRING', nullable: true },
    mode: { type: 'STRING', nullable: true, enum: [...PAYMENT_MODE_VALUES] },
    reference: { type: 'STRING', nullable: true },
    bankName: { type: 'STRING', nullable: true },
    payerName: { type: 'STRING', nullable: true },
    payeeName: { type: 'STRING', nullable: true },
    status: { type: 'STRING', nullable: true, enum: ['SUCCESS', 'FAILED', 'PENDING'] },
    confidence: { type: 'NUMBER', nullable: true },
  },
  required: ['amount', 'date', 'mode', 'reference', 'bankName', 'payerName', 'payeeName', 'status', 'confidence'],
}

/** Asks Gemini to read the photo. Returns null when reading is not set up or fails: the form is then filled in by hand. */
export async function readPaymentProof(buffer: Buffer, mimeType: string): Promise<PaymentReading | null> {
  if (!readingConfigured()) return null
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY!.trim() },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: PROMPT }, { inline_data: { mime_type: mimeType, data: buffer.toString('base64') } }] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: RESPONSE_SCHEMA },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) {
      logger.warn({ status: res.status }, 'Payment reading: Gemini refused the request')
      return null
    }
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
    const parsed = ReadingSchema.safeParse(JSON.parse(text))
    if (!parsed.success) return null
    const r = parsed.data
    // A date in the future or long ago is a misreading
    if (r.date) {
      const t = Date.parse(r.date)
      if (Number.isNaN(t) || t > Date.now() + 2 * 86_400_000 || t < Date.now() - 400 * 86_400_000) r.date = null
    }
    if (r.reference) r.reference = r.reference.replace(/\s+/g, '')
    return r
  } catch (err) {
    logger.warn({ err: err instanceof Error ? err.message : 'unknown' }, 'Payment reading failed')
    return null
  }
}

// ── Which unit paid ─────────────────────────────────────────────────────────

const words = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !['mr', 'mrs', 'smt', 'shri', 'the', 'and'].includes(w))

export interface UnitSuggestion { unitId: string; reason: string }

/** The names a payment for each unit could come from: owners, tenants and the billing name */
export const unitNames = (db: SocietyDb) => db.unit.findMany({
  select: {
    id: true, unitNumber: true, billingName: true,
    owners: { where: { toDate: null }, select: { name: true } },
    rentAgreements: { where: { endedOn: null }, select: { tenantNames: true } },
  },
})
type UnitNames = Awaited<ReturnType<typeof unitNames>>

/**
 * Units that may have made a payment: the payer's name against owners, tenants and billing names, and the amount
 * against what each unit owes. Best first, at most three. `text` (a bank statement's line) also counts when it has the
 * unit's number in it, which is what bills ask members to write.
 */
export function rankUnits(units: UnitNames, reading: { payerName: string | null; amountPaise: number | null; text?: string }, balances: Map<string, number>): UnitSuggestion[] {
  const payer = new Set(words(reading.payerName ?? reading.text ?? ''))
  const { amountPaise } = reading
  if (payer.size === 0 && !amountPaise) return []
  const scored = units.map((u) => {
    const names = [u.billingName ?? '', ...u.owners.map((o) => o.name), ...u.rentAgreements.map((r) => r.tenantNames)]
    let best = 0
    let who = ''
    for (const n of names) {
      const hits = words(n).filter((x) => payer.has(x)).length
      if (hits > best) { best = hits; who = n }
    }
    const owes = balances.get(u.id) ?? 0
    const amountMatches = !!amountPaise && owes > 0 && owes === amountPaise
    const numberInText = !!reading.text && hasUnitNumber(reading.text, u.unitNumber)
    const score = best * 2 + (amountMatches ? 3 : 0) + (numberInText ? 5 : 0)
    const reason = [numberInText ? 'has the unit number' : '', best > 0 ? `name matches ${who}` : '', amountMatches ? 'amount equals the dues' : ''].filter(Boolean).join(', ')
    return { unitId: u.id, score, reason }
  })
  return scored.filter((s) => s.score >= 2).sort((a, b) => b.score - a.score).slice(0, 3).map(({ unitId, reason }) => ({ unitId, reason }))
}

/** "A-101" in "UPI/PATIL/A 101 MAINT": the letters and digits in order, not part of a longer number. A bare number ("4") is too common to count. */
export function hasUnitNumber(text: string, unitNumber: string): boolean {
  const parts = unitNumber.toUpperCase().match(/[A-Z]+|\d+/g) ?? []
  if (!parts.some((p) => /[A-Z]/.test(p)) || !parts.some((p) => /\d/.test(p))) return false
  return new RegExp(`(?<![A-Z0-9])${parts.join('[^A-Z0-9]{0,2}')}(?![A-Z0-9])`).test(text.toUpperCase())
}

export async function suggestUnits(db: SocietyDb, reading: Pick<PaymentReading, 'payerName' | 'amount'>, balances: Map<string, number>): Promise<UnitSuggestion[]> {
  return rankUnits(await unitNames(db), { payerName: reading.payerName, amountPaise: reading.amount ? Math.round(reading.amount * 100) : null }, balances)
}
