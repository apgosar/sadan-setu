import { z } from 'zod'
import { assertUnlocked } from '@/lib/accounts/lock'
import { audit } from '@/lib/audit'
import { transaction, type SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { formatDate, formatPaise } from '@/lib/format'
import { formatSerial, nextNumber } from '@/lib/numbering'
import { PAYMENT_MODE_VALUES } from '@/lib/status'
import { billingSettings } from './accounts'
import { addDays, dayOf, financialYear } from './periods'
import { isOwnProof, ReadingSchema } from './reading'

/**
 * Recording money received from a unit, and taking it back out of the account when a cheque bounces or an entry was
 * a mistake (the payment stays, marked, so the receipt numbers have no gaps). Each payment gets a receipt number,
 * R/26-27/0001, counted per financial year.
 */

interface Actor { societyId: string; userId: string }

const optionalText = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => v || null)

export const PaymentSchema = z.object({
  unitId: z.string({ message: 'Choose the unit that paid' }).min(1, 'Choose the unit that paid'),
  amount: z.coerce.number({ message: 'Enter the amount' }).positive('Enter the amount received').max(10_000_000, 'The amount is too large').transform((r) => Math.round(r * 100)),
  paidOn: z.coerce.date({ message: 'Enter the date of payment' }),
  mode: z.enum(PAYMENT_MODE_VALUES, { message: 'Choose how it was paid' }),
  reference: optionalText(60).transform((v) => (v ? v.replace(/\s+/g, '').toUpperCase() : null)),
  bankName: optionalText(80),
  payerName: optionalText(120),
  chequeDate: z.coerce.date().nullable().optional(),
  notes: optionalText(500),
  /** The stored photo, from the reading step */
  proofKey: z.string().max(300).nullable().optional(),
  proofMimeType: z.string().max(60).nullable().optional(),
  reading: ReadingSchema.nullable().optional(),
  /** Save even though a payment with the same reference is already recorded */
  allowDuplicate: z.boolean().optional(),
}).superRefine((p, ctx) => {
  if (dayOf(p.paidOn) > addDays(dayOf(new Date()), 1)) ctx.addIssue({ code: 'custom', path: ['paidOn'], message: 'The date of payment cannot be in the future' })
  if ((p.mode === 'CHEQUE' || p.mode === 'UPI' || p.mode === 'NEFT' || p.mode === 'IMPS') && !p.reference) {
    ctx.addIssue({ code: 'custom', path: ['reference'], message: p.mode === 'CHEQUE' ? 'Enter the cheque number' : 'Enter the UTR or transaction id' })
  }
})
export type PaymentInput = z.infer<typeof PaymentSchema>

/** The same reference already recorded (not bounced or reversed): the usual sign of a payment entered twice. */
export async function findDuplicate(db: SocietyDb, reference: string | null, excludeId?: string) {
  if (!reference) return null
  return db.payment.findFirst({
    where: { reference, status: 'RECORDED', ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true, receiptNo: true, amountPaise: true, paidOn: true, unit: { select: { unitNumber: true } } },
  })
}

/** `bankEntryId`: the line of the bank statement this payment is (lib/billing/bank.ts); both are written together. */
export async function recordPayment(db: SocietyDb, actor: Actor, input: PaymentInput, bankEntryId?: string) {
  const unit = await db.unit.findUnique({ where: { id: input.unitId }, select: { id: true, unitNumber: true } })
  if (!unit) throw fail('invalid', 'Choose a unit of this society')
  if (input.proofKey && !isOwnProof(actor.societyId, input.proofKey)) throw fail('invalid', 'Take the photo of the payment again')
  if (!input.allowDuplicate) {
    const dup = await findDuplicate(db, input.reference)
    if (dup) {
      throw fail('conflict', `${input.reference} is already recorded: ${formatPaise(dup.amountPaise)} from ${dup.unit.unitNumber} on ${formatDate(dup.paidOn)}${dup.receiptNo ? ` (receipt ${dup.receiptNo})` : ''}. Save anyway only if this is a different payment`)
    }
  }
  const settings = await billingSettings(db, actor.societyId)
  const paidOn = dayOf(input.paidOn)
  await assertUnlocked(db, actor.societyId, paidOn)
  const fy = financialYear(paidOn)

  const payment = await transaction(db, async (tx) => {
    const n = await nextNumber(tx, actor.societyId, `receipt:${fy}`)
    const created = await tx.payment.create({
      data: {
        societyId: actor.societyId, unitId: unit.id, amountPaise: input.amount, paidOn, mode: input.mode,
        reference: input.reference, bankName: input.bankName, payerName: input.payerName,
        chequeDate: input.chequeDate ? dayOf(input.chequeDate) : null, notes: input.notes,
        proofKey: input.proofKey ?? null, proofMimeType: input.proofKey ? (input.proofMimeType ?? null) : null,
        reading: input.reading ?? undefined,
        receiptNo: formatSerial(`${settings.receiptPrefix}/${fy}`, n, 4, '/'), enteredById: actor.userId,
      },
    })
    if (bankEntryId) {
      const { count } = await tx.bankEntry.updateMany({ where: { id: bankEntryId, status: 'UNMATCHED' }, data: { status: 'MATCHED', paymentId: created.id } })
      if (count === 0) throw fail('conflict', 'This bank entry is already matched. Reload the page')
    }
    return created
  })
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'payment', entityId: payment.id, action: 'recorded', newValues: { unit: unit.unitNumber, amountPaise: input.amount, mode: input.mode, reference: input.reference, receiptNo: payment.receiptNo } })
  return payment
}

export const PaymentStatusSchema = z.object({
  status: z.enum(['BOUNCED', 'REVERSED'], { message: 'Choose what happened' }),
  date: z.coerce.date({ message: 'Enter the date' }),
  reason: z.string().trim().min(3, 'Say why, for the record').max(300, 'The reason is too long'),
})

/** A bounced cheque or a payment entered by mistake: it stops counting, and stays listed with the reason. */
export async function setPaymentStatus(db: SocietyDb, actor: Actor, id: string, input: z.infer<typeof PaymentStatusSchema>) {
  const payment = await db.payment.findUnique({ where: { id } })
  if (!payment) throw fail('notFound', 'Payment not found')
  if (payment.status !== 'RECORDED') throw fail('invalid', 'This payment is already marked as bounced or reversed')
  if (input.status === 'BOUNCED' && payment.mode !== 'CHEQUE') throw fail('invalid', 'Only a cheque can bounce. Use Reverse for other payments')
  await assertUnlocked(db, actor.societyId, dayOf(input.date) > payment.paidOn ? dayOf(input.date) : payment.paidOn)
  const updated = await transaction(db, async (tx) => {
    // Entered by mistake: its line of the bank statement is free to be matched again. A bounced cheque keeps its line
    if (input.status === 'REVERSED') await tx.bankEntry.updateMany({ where: { paymentId: id }, data: { paymentId: null, status: 'UNMATCHED' } })
    return tx.payment.update({ where: { id }, data: { status: input.status, statusDate: dayOf(input.date), statusReason: input.reason } })
  })
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'payment', entityId: id, action: input.status === 'BOUNCED' ? 'bounced' : 'reversed', oldValues: { status: payment.status }, newValues: input })
  return updated
}
