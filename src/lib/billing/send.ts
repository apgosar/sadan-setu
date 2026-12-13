import crypto from 'crypto'
import { audit } from '@/lib/audit'
import type { SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { formatDate, formatMoney } from '@/lib/format'
import { logger } from '@/lib/logger'
import { getPresignedUrl, uploadFile } from '@/lib/storage'
import { MAINTENANCE_BILL_TEMPLATE, PAYMENT_RECEIPT_TEMPLATE, resolveTemplateId, sendWhatsApp, whatsappConfigured } from '@/lib/whatsapp'
import { billPdf, receiptPdf } from './pdf'
import { unitMobile } from './billable'

/**
 * Bills and receipts on WhatsApp (Gupshup templates with the PDF as the document header). Without the Gupshup settings
 * the messages are simulated and marked "Sent (test mode)", so the whole flow can be tried before the templates are
 * approved. A run's bills are sent one after another in the background; each bill keeps its own status.
 */

/** A link WhatsApp can fetch the PDF from: a copy in the bucket with a signed link valid for a week. */
async function documentLink(societyId: string, pdf: Buffer): Promise<string | undefined> {
  if ((process.env.STORAGE_PROVIDER ?? 'local') === 'local') return undefined // a local file cannot be fetched by WhatsApp
  const fileName = `${crypto.randomUUID()}.pdf`
  const folder = `societies/${societyId}/shared`
  await uploadFile({ buffer: pdf, mimeType: 'application/pdf', folder, fileName })
  return getPresignedUrl(`${folder}/${fileName}`, 7 * 24 * 3600)
}

function checkTemplate(template: string) {
  if (whatsappConfigured() && !resolveTemplateId(template)) throw fail('unavailable', 'Sending on WhatsApp is not set up yet. Ask the administrator to add the WhatsApp template')
}

/** Sends one issued bill. Records the outcome on the bill; does not throw for a failed send. */
export async function sendBill(db: SocietyDb, societyId: string, billId: string, userId?: string) {
  checkTemplate(MAINTENANCE_BILL_TEMPLATE)
  const { pdf, fileName, data } = await billPdf(db, societyId, billId)
  const { bill, society } = data
  if (bill.status !== 'ISSUED') throw fail('invalid', 'Only issued bills can be sent')
  // A number added to the unit after the bill was issued is used (and kept on the bill)
  let to = bill.billedToMobile
  if (!to) {
    const unit = await db.unit.findUnique({ where: { id: bill.unitId }, select: { billingMobile: true, owners: { where: { toDate: null }, orderBy: { holderOrder: 'asc' }, select: { mobile: true } } } })
    to = unit ? unitMobile(unit) : null
    if (!to) {
      await db.bill.update({ where: { id: billId }, data: { sendStatus: 'NO_MOBILE', sendError: null } })
      return 'NO_MOBILE'
    }
    await db.bill.update({ where: { id: billId }, data: { billedToMobile: to } })
  }
  try {
    const result = await sendWhatsApp({
      to,
      templateName: MAINTENANCE_BILL_TEMPLATE,
      message: `Maintenance bill ${bill.number} for ${bill.unit.unitNumber}`,
      templateBodyParams: [society.name, bill.unit.unitNumber, bill.run.label, formatMoney(Math.max(bill.totalDuePaise, 0) / 100), formatDate(bill.dueDate)],
      documentHeaderUrl: await documentLink(societyId, pdf),
      documentHeaderFilename: fileName,
    })
    const status = result.status === 'simulated' ? 'SIMULATED' : 'SENT'
    await db.bill.update({ where: { id: billId }, data: { sendStatus: status, sentAt: new Date(), sendError: null } })
    if (userId) await audit({ societyId, userId, entityType: 'bill', entityId: billId, action: 'sent on WhatsApp', newValues: { status } })
    return status
  } catch (err) {
    logger.warn({ billId, err: err instanceof Error ? err.message : 'unknown' }, 'Bill not sent on WhatsApp')
    await db.bill.update({ where: { id: billId }, data: { sendStatus: 'FAILED', sendError: 'WhatsApp did not accept the message' } })
    return 'FAILED'
  }
}

/** Marks a run's bills for sending: the ones not sent yet, or every one when `again`. Returns how many. */
export async function queueRun(db: SocietyDb, runId: string, again: boolean) {
  checkTemplate(MAINTENANCE_BILL_TEMPLATE)
  const run = await db.billRun.findUnique({ where: { id: runId }, select: { status: true } })
  if (!run) throw fail('notFound', 'Bill run not found')
  if (run.status !== 'ISSUED') throw fail('invalid', 'Issue the bills before sending them')
  const { count } = await db.bill.updateMany({
    where: { runId, status: 'ISSUED', ...(again ? {} : { sendStatus: { in: ['NOT_SENT', 'FAILED', 'NO_MOBILE'] } }) },
    data: { sendStatus: 'QUEUED' },
  })
  return count
}

/** Sends the queued bills of a run, one at a time (runs after the response, see the send route). */
export async function sendQueued(db: SocietyDb, societyId: string, runId: string, userId: string) {
  let sent = 0
  for (;;) {
    const next = await db.bill.findFirst({ where: { runId, sendStatus: 'QUEUED' }, orderBy: { number: 'asc' }, select: { id: true } })
    if (!next) break
    try {
      await sendBill(db, societyId, next.id)
      sent += 1
    } catch (err) {
      logger.warn({ billId: next.id, err: err instanceof Error ? err.message : 'unknown' }, 'Bill could not be prepared for WhatsApp')
      await db.bill.update({ where: { id: next.id }, data: { sendStatus: 'FAILED', sendError: 'The bill could not be prepared' } })
    }
  }
  await audit({ societyId, userId, entityType: 'billRun', entityId: runId, action: 'sent on WhatsApp', newValues: { bills: sent } })
}

/** Sends a payment's receipt to the unit's billing mobile (or first owner with a mobile). */
export async function sendReceipt(db: SocietyDb, societyId: string, paymentId: string, userId: string) {
  checkTemplate(PAYMENT_RECEIPT_TEMPLATE)
  const { pdf, fileName, data } = await receiptPdf(db, societyId, paymentId)
  const { payment: p, society } = data
  if (p.status !== 'RECORDED') throw fail('invalid', 'This payment was bounced or reversed: there is no receipt to send')
  const mobile = unitMobile(p.unit)
  if (!mobile) throw fail('invalid', `Add a mobile number for ${p.unit.unitNumber} first`)
  const result = await sendWhatsApp({
    to: mobile,
    templateName: PAYMENT_RECEIPT_TEMPLATE,
    message: `Receipt ${p.receiptNo} for ${p.unit.unitNumber}`,
    templateBodyParams: [society.name, formatMoney(p.amountPaise / 100), p.unit.unitNumber, formatDate(p.paidOn), p.receiptNo ?? ''],
    documentHeaderUrl: await documentLink(societyId, pdf),
    documentHeaderFilename: fileName,
  }).catch(() => { throw fail('unavailable', 'WhatsApp did not accept the message. Try again in a few minutes') })
  await db.payment.update({ where: { id: paymentId }, data: { receiptSentAt: new Date() } })
  await audit({ societyId, userId, entityType: 'payment', entityId: paymentId, action: 'receipt sent on WhatsApp', newValues: { status: result.status } })
  return result.status === 'simulated' ? 'SIMULATED' : 'SENT'
}
