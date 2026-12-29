import ExcelJS from 'exceljs'
import { fail } from '@/lib/errors'

/** Reading rows of text out of an Excel (.xlsx) or CSV file someone uploaded. */

/** What a cell shows, as text; dates as yyyy-mm-dd */
export function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v === 'object') {
    if ('result' in v && v.result !== undefined) return cellText(v.result as ExcelJS.CellValue)
    if ('richText' in v) return v.richText.map((t) => t.text).join('')
    if ('text' in v) return String(v.text)
  }
  return String(v).trim()
}

/** One line of a CSV file can hold quoted commas, quotes ("") and line breaks. The separator is the commonest of , ; and tab. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '')
  const sample = clean.slice(0, 5000)
  const sep = [',', ';', '\t'].map((c) => ({ c, n: sample.split(c).length })).sort((a, b) => b.n - a.n)[0].c
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const endRow = () => { row.push(cell.trim()); rows.push(row); row = []; cell = '' }
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === sep) { row.push(cell.trim()); cell = '' }
    else if (ch === '\n') endRow()
    else if (ch !== '\r') cell += ch
  }
  if (cell || row.length) endRow()
  return rows
}

/** Every row of the first sheet (or of the CSV) as text. */
export async function readRows(buffer: Buffer): Promise<string[][]> {
  const isZip = buffer.length > 4 && buffer.readUInt32BE(0) === 0x504b0304
  const isOldExcel = buffer.length > 4 && buffer.readUInt32BE(0) === 0xd0cf11e0
  if (isOldExcel) throw fail('invalid', 'This is an old Excel file (.xls). Open it and save it as .xlsx or CSV, then choose that')
  if (!isZip) {
    if (buffer.subarray(0, 4000).includes(0) || buffer.subarray(0, 5).toString() === '%PDF-') throw fail('invalid', 'Choose an Excel (.xlsx) or CSV file')
    return parseCsv(buffer.toString('utf8'))
  }
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(buffer as unknown as ArrayBuffer)
  } catch {
    throw fail('invalid', 'This Excel file could not be read. Save it again as .xlsx or CSV and choose that')
  }
  const ws = wb.worksheets[0]
  if (!ws) throw fail('invalid', 'The file has no sheet')
  const rows: string[][] = []
  for (let r = 1; r <= ws.rowCount; r++) {
    const cells: string[] = []
    for (let c = 1; c <= Math.min(ws.columnCount, 60); c++) cells.push(cellText(ws.getRow(r).getCell(c).value))
    rows.push(cells)
  }
  return rows
}
