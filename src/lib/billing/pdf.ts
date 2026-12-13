import type { SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { amountInWords, formatDate, formatMoney } from '@/lib/format'
import { escapeHtml } from '@/lib/html-escape'
import { renderHtmlToPdf } from '@/lib/pdf/renderer'
import { formatPhone } from '@/lib/phone'
import { categoryLabel, paymentModeLabel } from '@/lib/status'

/**
 * The maintenance bill and the payment receipt as A4 PDFs, on the society's letterhead. The same PDF is downloaded
 * from the screens and attached to the WhatsApp message.
 */

const e = (v: string | null | undefined) => escapeHtml(v ?? '')
const money = (paise: number) => formatMoney(paise / 100)

type SocietyRow = NonNullable<Awaited<ReturnType<SocietyDb['society']['findUnique']>>>

// Print styles for the PDF only (rendered by Chromium, never part of the app's screens)
const STYLE = `
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #1f2937; font-size: 12px; margin: 0; }
  .head { text-align: center; border-bottom: 2px solid #1f2937; padding-bottom: 10px; margin-bottom: 14px; }
  .head h1 { font-size: 18px; margin: 0 0 4px; }
  .head p { margin: 2px 0; color: #4b5563; }
  h2 { text-align: center; font-size: 14px; letter-spacing: 1px; margin: 0 0 12px; }
  .meta { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 14px; }
  .meta table td { padding: 2px 8px 2px 0; vertical-align: top; }
  .meta .k { color: #6b7280; }
  table.lines { width: 100%; border-collapse: collapse; }
  table.lines th, table.lines td { border: 1px solid #d1d5db; padding: 6px 8px; }
  table.lines th { background: #f3f4f6; text-align: left; }
  table.lines td.num, table.lines th.num { text-align: right; white-space: nowrap; }
  table.lines .basis { color: #6b7280; font-size: 10px; }
  table.lines tr.sub td { background: #f9fafb; font-weight: bold; }
  table.lines tr.total td { background: #eef2ff; font-weight: bold; font-size: 13px; }
  .words { margin: 8px 0 14px; font-style: italic; }
  .box { border: 1px solid #d1d5db; border-radius: 6px; padding: 10px 12px; margin-bottom: 12px; }
  .box h3 { margin: 0 0 6px; font-size: 12px; }
  .note { white-space: pre-wrap; color: #374151; }
  .sign { margin-top: 36px; display: flex; justify-content: space-between; align-items: flex-end; color: #6b7280; }
  .sign strong { color: #1f2937; }
  .stamp { border: 2px solid #b91c1c; color: #b91c1c; display: inline-block; padding: 4px 10px; font-weight: bold; transform: rotate(-4deg); margin-bottom: 10px; }
`

function letterhead(s: SocietyRow) {
  const reg = [s.registrationNumber ? `Regn. No. ${e(s.registrationNumber)}` : '', s.registrationDate ? `dated ${formatDate(s.registrationDate)}` : ''].filter(Boolean).join(' ')
  const contact = [s.contactNumbers ? `Phone ${e(s.contactNumbers)}` : '', s.email ? e(s.email) : '', s.gstin ? `GSTIN ${e(s.gstin)}` : ''].filter(Boolean).join(' · ')
  return `<div class="head"><h1>${e(s.name)}</h1>${reg ? `<p>${reg}</p>` : ''}<p>${e([s.address, s.city, s.pincode].filter(Boolean).join(', '))}</p>${contact ? `<p>${contact}</p>` : ''}</div>`
}

function bankBox(s: SocietyRow) {
  const rows = [
    s.bankAccountName ? `Account name: <strong>${e(s.bankAccountName)}</strong>` : '',
    s.bankName ? `Bank: ${e(s.bankName)}` : '',
    s.bankAccountNumber ? `Account no.: <strong>${e(s.bankAccountNumber)}</strong>` : '',
    s.bankIfsc ? `IFSC: <strong>${e(s.bankIfsc)}</strong>` : '',
    s.upiId ? `UPI: <strong>${e(s.upiId)}</strong>` : '',
  ].filter(Boolean)
  if (rows.length === 0) return ''
  return `<div class="box"><h3>Pay to</h3>${rows.join('<br>')}<br><span class="basis">Write your unit number in the payment remarks.</span></div>`
}

const page = (title: string, body: string) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${e(title)}</title><style>${STYLE}</style></head><body>${body}</body></html>`

export async function loadBillForPdf(db: SocietyDb, societyId: string, billId: string) {
  const [bill, society] = await Promise.all([
    db.bill.findUnique({
      where: { id: billId },
      include: { lines: { orderBy: { sequence: 'asc' } }, run: { select: { label: true } }, unit: { select: { unitNumber: true, category: true, configuration: true, carpetAreaSqft: true, building: { select: { name: true } } } } },
    }),
    db.society.findUnique({ where: { id: societyId } }),
  ])
  if (!bill || !society) throw fail('notFound', 'Bill not found')
  return { bill, society }
}
type BillData = Awaited<ReturnType<typeof loadBillForPdf>>

export function billHtml({ bill, society }: BillData) {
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
        ${bill.interestPaise ? `<tr><td></td><td>Interest on late payment, at ${society.interestRatePercent}% a year</td><td class="num">${money(bill.interestPaise)}</td></tr>` : ''}
        ${prev > 0 ? `<tr><td></td><td>Arrears (unpaid on the bill date)</td><td class="num">${money(prev)}</td></tr>` : prev < 0 ? `<tr><td></td><td>Less: paid in advance</td><td class="num">−${money(-prev)}</td></tr>` : ''}
        <tr class="total"><td></td><td>${bill.totalDuePaise > 0 ? `Total payable by ${formatDate(bill.dueDate)}` : 'Balance in your favour'}</td><td class="num">${money(Math.abs(bill.totalDuePaise))}</td></tr>
      </tbody>
    </table>
    <div class="words">${bill.totalDuePaise > 0 ? e(amountInWords(bill.totalDuePaise / 100)) : ''}</div>
    ${bill.totalDuePaise > 0 ? bankBox(society) : ''}
    ${society.interestRatePercent > 0 ? `<p class="basis">Interest at ${society.interestRatePercent}% a year is charged on dues not paid by the due date${society.interestGraceDays ? ` (after ${society.interestGraceDays} days' grace)` : ''}.</p>` : ''}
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
