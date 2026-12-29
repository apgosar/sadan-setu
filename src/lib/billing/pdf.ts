import type { SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { amountInWords, formatDate, formatMoney } from '@/lib/format'
import { renderHtmlToPdf } from '@/lib/pdf/renderer'
import { e, letterhead, page, type SocietyRow } from '@/lib/pdf/society-page'
import { formatPhone } from '@/lib/phone'
import { categoryLabel, paymentModeLabel } from '@/lib/status'
import { billingSettings } from './accounts'
import { interestOn } from './interest'
import { qrSvg } from './qr'
import { upiLink, upiNote } from './upi'

/**
 * The maintenance bill and the payment receipt as A4 PDFs, on the society's letterhead. The same PDF is downloaded
 * from the screens and attached to the WhatsApp message.
 */

const money = (paise: number) => formatMoney(paise / 100)

/** Where to pay, with a UPI code for the amount when the society has a UPI ID. */
function bankBox(s: SocietyRow, amountPaise: number, note: string) {
  const rows = [
    s.bankAccountName ? `Account name: <strong>${e(s.bankAccountName)}</strong>` : '',
    s.bankName ? `Bank: ${e(s.bankName)}` : '',
    s.bankAccountNumber ? `Account no.: <strong>${e(s.bankAccountNumber)}</strong>` : '',
    s.bankIfsc ? `IFSC: <strong>${e(s.bankIfsc)}</strong>` : '',
    s.upiId ? `UPI: <strong>${e(s.upiId)}</strong>` : '',
  ].filter(Boolean)
  if (rows.length === 0) return ''
  const link = upiLink({ upiId: s.upiId, name: s.bankAccountName || s.name, amountPaise, note })
  return `<div class="box pay"><div><h3>Pay to</h3>${rows.join('<br>')}<br><span class="basis">Write your unit number in the payment remarks.</span></div>${link ? `<div class="qr">${qrSvg(link, '32mm')}<br>Scan to pay ₹${money(amountPaise)}<br>with any UPI app</div>` : ''}</div>`
}

export async function loadBillForPdf(db: SocietyDb, societyId: string, billId: string) {
  const [bill, society, settings] = await Promise.all([
    db.bill.findUnique({
      where: { id: billId },
      include: { lines: { orderBy: { sequence: 'asc' } }, run: { select: { label: true } }, unit: { select: { unitNumber: true, category: true, configuration: true, carpetAreaSqft: true, building: { select: { name: true } } } } },
    }),
    db.society.findUnique({ where: { id: societyId } }),
    billingSettings(db, societyId),
  ])
  if (!bill || !society) throw fail('notFound', 'Bill not found')
  return { bill, society, interest: interestOn(settings.interest, bill.billDate) }
}
type BillData = Awaited<ReturnType<typeof loadBillForPdf>>

export function billHtml({ bill, society, interest }: BillData) {
  const u = bill.unit
  const prev = bill.previousBalancePaise
  const rows = bill.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${e(l.name)}${l.basis ? `<div class="basis">${e(l.basis)}</div>` : ''}</td><td class="num">${money(l.amountPaise)}</td></tr>`).join('')
  const body = `
    ${letterhead(society)}
    <h2>MAINTENANCE BILL · ${e(bill.run.label.toUpperCase())}</h2>
    ${bill.status === 'DRAFT' ? '<div class="stamp">DRAFT</div>' : bill.status === 'CANCELLED' ? '<div class="stamp">CANCELLED</div>' : ''}
    <div class="meta">
      <table>
        <tr><td class="k">Bill no.</td><td><strong>${e(bill.number ?? 'Draft')}</strong></td></tr>
        <tr><td class="k">Bill date</td><td>${formatDate(bill.billDate)}</td></tr>
        <tr><td class="k">Due date</td><td><strong>${formatDate(bill.dueDate)}</strong></td></tr>
      </table>
      <table>
        <tr><td class="k">Unit</td><td><strong>${e(u.unitNumber)}</strong>, ${e(u.building.name)}</td></tr>
        <tr><td class="k">Member</td><td>${e(bill.billedToName ?? '—')}</td></tr>
        <tr><td class="k">Type</td><td>${e([categoryLabel(u.category), u.configuration].filter(Boolean).join(' '))}${u.carpetAreaSqft ? ` · ${u.carpetAreaSqft} sq ft carpet` : ''}</td></tr>
      </table>
    </div>
    <table class="lines">
      <thead><tr><th>No.</th><th>Particulars</th><th class="num">Amount (₹)</th></tr></thead>
      <tbody>
        ${rows || '<tr><td></td><td>No charges this period</td><td class="num">0.00</td></tr>'}
        <tr class="sub"><td></td><td>Charges for ${e(bill.run.label)}</td><td class="num">${money(bill.chargesPaise)}</td></tr>
        ${bill.interestPaise ? `<tr><td></td><td>Interest on late payment</td><td class="num">${money(bill.interestPaise)}</td></tr>` : ''}
        ${prev > 0 ? `<tr><td></td><td>Arrears (unpaid on the bill date)</td><td class="num">${money(prev)}</td></tr>` : prev < 0 ? `<tr><td></td><td>Less: paid in advance</td><td class="num">−${money(-prev)}</td></tr>` : ''}
        <tr class="total"><td></td><td>${bill.totalDuePaise > 0 ? `Total payable by ${formatDate(bill.dueDate)}` : 'Balance in your favour'}</td><td class="num">${money(Math.abs(bill.totalDuePaise))}</td></tr>
      </tbody>
    </table>
    <div class="words">${bill.totalDuePaise > 0 ? e(amountInWords(bill.totalDuePaise / 100)) : ''}</div>
    ${bill.totalDuePaise > 0 ? bankBox(society, bill.totalDuePaise, upiNote(u.unitNumber, bill.number)) : ''}
    ${interest.ratePercent > 0 ? `<p class="basis">Simple interest at ${interest.ratePercent}% a year is charged on dues not paid by the due date${interest.graceDays ? ` (after ${interest.graceDays} days' grace)` : ''}.</p>` : ''}
    ${society.billNote ? `<div class="box note">${e(society.billNote)}</div>` : ''}
    <div class="sign"><span>This is a computer generated bill.</span><span>For <strong>${e(society.name)}</strong><br><br>Hon. Secretary / Treasurer</span></div>`
  return page(`Bill ${bill.number ?? ''}`, body)
}

export async function billPdf(db: SocietyDb, societyId: string, billId: string) {
  const data = await loadBillForPdf(db, societyId, billId)
  const pdf = await renderHtmlToPdf(billHtml(data), { margin: '18mm' })
  const fileName = `Bill_${(data.bill.number ?? 'Draft').replace(/[^\w-]+/g, '-')}_${data.bill.unit.unitNumber.replace(/[^\w-]+/g, '-')}.pdf`
  return { pdf, fileName, data }
}

export async function loadPaymentForPdf(db: SocietyDb, societyId: string, paymentId: string) {
  const [payment, society] = await Promise.all([
    db.payment.findUnique({ where: { id: paymentId }, include: { unit: { select: { unitNumber: true, billingName: true, billingMobile: true, building: { select: { name: true } }, owners: { where: { toDate: null }, orderBy: { holderOrder: 'asc' }, select: { name: true, mobile: true } } } } } }),
    db.society.findUnique({ where: { id: societyId } }),
  ])
  if (!payment || !society) throw fail('notFound', 'Payment not found')
  return { payment, society }
}
type PaymentData = Awaited<ReturnType<typeof loadPaymentForPdf>>

/** Who a receipt is made out to: the payer as recorded, else the unit's billing name or owners. */
export const receivedFrom = (p: PaymentData['payment']) => p.payerName || p.unit.billingName || p.unit.owners.map((o) => o.name).join(', ') || `the member of ${p.unit.unitNumber}`

export function receiptHtml({ payment: p, society }: PaymentData) {
  const how = [
    paymentModeLabel(p.mode),
    p.reference ? (p.mode === 'CHEQUE' ? `cheque no. ${e(p.reference)}` : `ref. ${e(p.reference)}`) : '',
    p.chequeDate ? `dated ${formatDate(p.chequeDate)}` : '',
    p.bankName ? `drawn on ${e(p.bankName)}` : '',
  ].filter(Boolean).join(', ')
  const stamp = p.status === 'BOUNCED' ? 'CHEQUE BOUNCED' : p.status === 'REVERSED' ? 'REVERSED' : ''
  const body = `
    ${letterhead(society)}
    <h2>RECEIPT</h2>
    ${stamp ? `<div class="stamp">${stamp}${p.statusDate ? ` ON ${formatDate(p.statusDate)}` : ''}</div>` : ''}
    <div class="meta">
      <table><tr><td class="k">Receipt no.</td><td><strong>${e(p.receiptNo)}</strong></td></tr><tr><td class="k">Date</td><td>${formatDate(p.paidOn)}</td></tr></table>
      <table><tr><td class="k">Unit</td><td><strong>${e(p.unit.unitNumber)}</strong>, ${e(p.unit.building.name)}</td></tr></table>
    </div>
    <p>Received with thanks from <strong>${e(receivedFrom(p))}</strong>, unit ${e(p.unit.unitNumber)}, the sum of
      <strong>₹${money(p.amountPaise)}</strong> (${e(amountInWords(p.amountPaise / 100))}) by ${how}, towards maintenance and other charges.</p>
    ${p.mode === 'CHEQUE' ? '<p class="basis">Subject to realisation of the cheque.</p>' : ''}
    <div class="sign"><span>This is a computer generated receipt.</span><span>For <strong>${e(society.name)}</strong><br><br>Hon. Treasurer</span></div>`
  return page(`Receipt ${p.receiptNo ?? ''}`, body)
}

export async function receiptPdf(db: SocietyDb, societyId: string, paymentId: string) {
  const data = await loadPaymentForPdf(db, societyId, paymentId)
  const pdf = await renderHtmlToPdf(receiptHtml(data), { margin: '18mm' })
  return { pdf, fileName: `Receipt_${(data.payment.receiptNo ?? data.payment.id).replace(/[^\w-]+/g, '-')}.pdf`, data }
}

/** The mobile a unit's bill or receipt goes to on WhatsApp. */
export const shownMobile = (m: string | null) => (m ? formatPhone(m) : '—')
