import { formatDate, formatMoney, formatNumber } from '@/lib/format'

/**
 * One shape for every report and register: columns, rows and totals. The screen (components/reports/ReportTable), the
 * Excel file (reports/excel.ts) and the PDF (reports/pdf.ts) are all made from it, so a new report is only its rows.
 * Client-safe.
 */

/** money: whole paise · date: yyyy-mm-dd · number: a plain number */
export type CellFormat = 'text' | 'date' | 'money' | 'number'
export type CellValue = string | number | null

export interface ReportColumn {
  key: string
  label: string
  format?: CellFormat
  /** Added up in the last row */
  total?: boolean
}
export interface ReportRow {
  cells: Record<string, CellValue>
  /** A heading or a subtotal inside the table; it is not counted in the totals */
  kind?: 'heading' | 'subtotal'
  /** Opened from the first cell on the screen */
  href?: string
}
export interface ReportTable {
  title: string
  /** "1 Apr 2026 to 31 Mar 2027", "As on 31/12/2026" */
  period: string
  columns: ReportColumn[]
  rows: ReportRow[]
  /** What the reader should know: what is counted, what is left out */
  notes?: string[]
  /** Shown when there are no rows */
  empty?: string
}

export const isNumeric = (c: ReportColumn) => c.format === 'money' || c.format === 'number'

/** A cell as text, for the screen and the PDF */
export function cellText(column: ReportColumn, value: CellValue | undefined): string {
  if (value === null || value === undefined || value === '') return ''
  if (column.format === 'money') return formatMoney(Number(value) / 100)
  if (column.format === 'number') return formatNumber(value)
  if (column.format === 'date') return formatDate(String(value))
  return String(value)
}

/** The totals row, or null when no column is added up */
export function totalsOf(table: ReportTable): Record<string, number> | null {
  const summed = table.columns.filter((c) => c.total)
  if (summed.length === 0 || table.rows.length === 0) return null
  const rows = table.rows.filter((r) => !r.kind)
  return Object.fromEntries(summed.map((c) => [c.key, rows.reduce((s, r) => s + Number(r.cells[c.key] ?? 0), 0)]))
}

export const reportFileName = (title: string, ext: string) => `${title.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '')}.${ext}`
