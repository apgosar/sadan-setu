import ExcelJS from 'exceljs'
import { APP_NAME } from '@/lib/brand'
import { isNumeric, totalsOf, type ReportTable } from './table'

const MONEY = '#,##,##0.00;[Red]-#,##,##0.00'

/** Sheet names hold at most 31 characters, none of []:*?/\ and no repeats */
function sheetName(title: string, used: Set<string>) {
  const base = title.replace(/[[\]:*?/\\]/g, ' ').slice(0, 28).trim() || 'Report'
  let name = base
  for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} ${i}`
  used.add(name.toLowerCase())
  return name
}

/** One Excel file with a sheet for each table: real numbers and dates, so it can be sorted, filtered and added up. */
export async function reportsToExcel(society: string, tables: ReportTable[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator = APP_NAME
  wb.created = new Date()
  const used = new Set<string>()
  for (const t of tables) {
    const ws = wb.addWorksheet(sheetName(t.title, used), { views: [{ state: 'frozen', ySplit: 4 }], pageSetup: { orientation: t.columns.length > 6 ? 'landscape' : 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } })
    ws.addRow([society]).font = { bold: true, size: 13 }
    ws.addRow([`${t.title}: ${t.period}`]).font = { bold: true }
    ws.addRow([])
    const head = ws.addRow(t.columns.map((c) => (c.format === 'money' ? `${c.label} (₹)` : c.label)))
    head.font = { bold: true }
    head.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } }
      cell.alignment = { wrapText: true, vertical: 'top' }
    })
    const excelRow = (cells: Record<string, string | number | null>) => t.columns.map((c) => {
      const v = cells[c.key]
      if (v === null || v === undefined || v === '') return null
      if (c.format === 'money') return Number(v) / 100
      if (c.format === 'number') return Number(v)
      if (c.format === 'date') return new Date(String(v))
      return String(v)
    })
    for (const r of t.rows) {
      const row = ws.addRow(excelRow(r.cells))
      if (r.kind) row.font = { bold: true }
    }
    const totals = totalsOf(t)
    if (totals) {
      const row = ws.addRow(excelRow({ ...totals, ...(t.columns[0].total ? {} : { [t.columns[0].key]: t.columns[0].format === 'date' ? null : 'Total' }) }))
      row.font = { bold: true }
      row.eachCell({ includeEmpty: true }, (cell) => { cell.border = { top: { style: 'thin' }, bottom: { style: 'double' } } })
    }
    t.columns.forEach((c, i) => {
      const col = ws.getColumn(i + 1)
      if (c.format === 'money') col.numFmt = MONEY
      if (c.format === 'date') col.numFmt = 'dd/mm/yyyy'
      const longest = Math.max(c.label.length, ...t.rows.slice(0, 500).map((r) => String(r.cells[c.key] ?? '').length))
      col.width = c.format === 'date' ? 12 : isNumeric(c) ? 16 : Math.min(45, Math.max(10, longest + 2))
    })
    if (t.rows.length > 0) ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + t.rows.length, column: t.columns.length } }
    if (t.notes?.length) {
      ws.addRow([])
      for (const n of t.notes) ws.addRow([n]).font = { italic: true, color: { argb: 'FF6B7280' } }
    }
  }
  return Buffer.from(await wb.xlsx.writeBuffer())
}
