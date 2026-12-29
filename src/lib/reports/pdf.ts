import { formatDate } from '@/lib/format'
import { renderHtmlToPdf } from '@/lib/pdf/renderer'
import { e, letterhead, page, type SocietyRow } from '@/lib/pdf/society-page'
import { cellText, isNumeric, totalsOf, type ReportTable } from './table'

const STYLE = `
  body { font-size: 10px; }
  table.lines th, table.lines td { padding: 4px 6px; }
  table.lines thead { display: table-header-group; }
  table.lines tr { break-inside: avoid; }
  table.lines tr.group td { background: #e5e7eb; font-weight: bold; }
  table.lines tr.total td { font-size: 11px; }
  .notes { margin-top: 10px; color: #6b7280; font-size: 9px; }
`

/** The body of one report, without the letterhead; the audit pack and letters use it too. */
export function tableHtml(t: ReportTable): string {
  const num = (i: number) => (isNumeric(t.columns[i]) ? ' class="num"' : '')
  const totals = totalsOf(t)
  const label = totals ? t.columns.findIndex((c) => !c.total) : -1
  return `<table class="lines">
    <thead><tr>${t.columns.map((c, i) => `<th${num(i)}>${e(c.label)}${c.format === 'money' ? ' (₹)' : ''}</th>`).join('')}</tr></thead>
    <tbody>
      ${t.rows.length === 0 ? `<tr><td colspan="${t.columns.length}">${e(t.empty ?? 'Nothing to show')}</td></tr>` : ''}
      ${t.rows.map((r) => `<tr${r.kind ? ` class="${r.kind === 'heading' ? 'group' : 'sub'}"` : ''}>${t.columns.map((c, i) => `<td${num(i)}>${e(cellText(c, r.cells[c.key]))}</td>`).join('')}</tr>`).join('')}
      ${totals ? `<tr class="total">${t.columns.map((c, i) => `<td${num(i)}>${i === label ? 'Total' : c.total ? e(cellText(c, totals[c.key])) : ''}</td>`).join('')}</tr>` : ''}
    </tbody></table>
    ${t.notes?.length ? `<div class="notes">${t.notes.map(e).join('<br>')}</div>` : ''}`
}

/** A report on the society's letterhead; on its side when it has many columns. */
export function reportPdf(society: SocietyRow, t: ReportTable): Promise<Buffer> {
  const body = `${letterhead(society)}<h2>${e(t.title.toUpperCase())}</h2><p class="basis" style="text-align:center">${e(t.period)} · Printed on ${formatDate(new Date())}</p>${tableHtml(t)}`
  return renderHtmlToPdf(page(t.title, body, STYLE), { margin: '12mm', landscape: t.columns.length > 6 })
}
