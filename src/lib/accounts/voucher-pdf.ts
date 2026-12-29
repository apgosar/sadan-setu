import type { SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { amountInWords, formatDate, formatPaise } from '@/lib/format'
import { renderHtmlToPdf } from '@/lib/pdf/renderer'
import { e, letterhead, page } from '@/lib/pdf/society-page'
import { voucherKindLabel } from '@/lib/status'

/** A voucher to print, sign and file with its bill. */
export async function voucherPdf(db: SocietyDb, societyId: string, id: string) {
  const [v, society] = await Promise.all([
    db.voucher.findUnique({ where: { id }, include: { lines: { orderBy: { sequence: 'asc' }, include: { account: { select: { name: true } } } } } }),
    db.society.findUniqueOrThrow({ where: { id: societyId } }),
  ])
  if (!v) throw fail('notFound', 'Voucher not found')
  const debit = v.lines.reduce((s, l) => s + Math.max(0, Number(l.amountPaise)), 0)
  const row = (k: string, value: string | null) => (value ? `<tr><td class="k">${k}</td><td>${e(value)}</td></tr>` : '')
  const html = page(v.number, `${letterhead(society)}
    ${v.status === 'CANCELLED' ? '<div class="stamp">CANCELLED</div>' : ''}
    <h2>${e(voucherKindLabel(v.kind).toUpperCase())}</h2>
    <div class="meta"><table>${row('Voucher no.', v.number)}${row(v.kind === 'RECEIPT' ? 'Received from' : 'Paid to', v.party)}${row('For', v.narration)}</table><table>${row('Date', formatDate(v.voucherDate))}${row('Cheque or reference', v.reference)}</table></div>
    <table class="lines"><thead><tr><th>Account</th><th class="num">Debit</th><th class="num">Credit</th></tr></thead><tbody>
      ${v.lines.map((l) => { const n = Number(l.amountPaise); return `<tr><td>${e(l.account.name)}</td><td class="num">${n > 0 ? formatPaise(n) : ''}</td><td class="num">${n < 0 ? formatPaise(-n) : ''}</td></tr>` }).join('')}
      <tr class="total"><td>Total</td><td class="num">${formatPaise(debit)}</td><td class="num">${formatPaise(debit)}</td></tr></tbody></table>
    <p class="words">${e(amountInWords(debit / 100))}</p>
    <div class="sign"><span>Treasurer</span><span>Secretary</span><span>Chairman</span><span>${v.kind === 'PAYMENT' ? 'Receiver&#39;s signature' : ''}</span></div>`)
  return { pdf: await renderHtmlToPdf(html), number: v.number }
}
