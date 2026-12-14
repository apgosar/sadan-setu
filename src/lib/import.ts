import ExcelJS from 'exceljs'
import { audit } from '@/lib/audit'
import { transaction, type SocietyDb, type SocietyTx } from '@/lib/db'
import { fail } from '@/lib/errors'
import { normalizePhone } from '@/lib/phone'
import { parseDate } from '@/lib/record-kinds'

/**
 * Loading a whole society from one Excel sheet: one row per unit, with its owners, share certificate, nominee, tenant,
 * parking and vehicles. A preview checks every row first and lists the problems by row number; the import then runs
 * in one transaction, so it either all goes in or nothing does. Running it again with corrected rows updates the units
 * it already created instead of duplicating them.
 */

export const IMPORT_COLUMNS = [
  { key: 'building', header: 'Building / wing', required: true, example: 'A', width: 14 },
  { key: 'unitNumber', header: 'Unit no.', required: true, example: 'A-101', width: 12 },
  { key: 'floor', header: 'Floor', required: true, example: '1', width: 8, note: '0 for ground floor' },
  { key: 'category', header: 'Type', example: 'Flat', width: 10, note: 'Flat, Shop, Office, Garage or Other' },
  { key: 'configuration', header: 'Configuration', example: '2BHK', width: 13 },
  { key: 'carpetArea', header: 'Carpet area (sq ft)', example: '650', width: 12 },
  { key: 'builtupArea', header: 'Built-up area (sq ft)', example: '780', width: 12 },
  { key: 'owner1', header: 'Owner 1', example: 'Ramesh Patil', width: 22 },
  { key: 'owner1Mobile', header: 'Owner 1 mobile', example: '9820012345', width: 14 },
  { key: 'owner2', header: 'Owner 2', example: 'Sunita Patil', width: 22 },
  { key: 'owner3', header: 'Owner 3', example: '', width: 18 },
  { key: 'certificateNo', header: 'Share certificate no.', example: '12', width: 12 },
  { key: 'shares', header: 'No. of shares', example: '5', width: 10 },
  { key: 'distinctiveFrom', header: 'Distinctive no. from', example: '56', width: 12 },
  { key: 'distinctiveTo', header: 'Distinctive no. to', example: '60', width: 12 },
  { key: 'certificateDate', header: 'Certificate issued on', example: '15/06/1998', width: 14 },
  { key: 'certificateNames', header: 'Names on certificate', example: '', width: 26, note: 'Separate names with ; (blank = the owners)' },
  { key: 'nominee', header: 'Nominee', example: 'Amit Patil', width: 18 },
  { key: 'occupancy', header: 'Occupied by', example: 'Owner', width: 12, note: 'Owner, Tenant or Vacant (a flat where the owner\'s family lives is Owner)' },
  { key: 'tenant', header: 'Tenant name', example: '', width: 20 },
  { key: 'tenantMobile', header: 'Tenant mobile', example: '', width: 14 },
  { key: 'rentStart', header: 'Rent agreement from', example: '', width: 14 },
  { key: 'rentEnd', header: 'Rent agreement till', example: '', width: 14 },
  { key: 'policeVerified', header: 'Police verification done', example: '', width: 12, note: 'Yes or No' },
  { key: 'parking', header: 'Parking slots', example: 'P12', width: 12, note: 'Separate slots with ,' },
  { key: 'vehicles', header: 'Vehicle numbers', example: 'MH01AB1234', width: 18, note: 'Separate numbers with ,' },
  { key: 'dues', header: 'Dues brought forward (₹)', example: '0', width: 14 },
] as const

type ColumnKey = (typeof IMPORT_COLUMNS)[number]['key']
type RawRow = Partial<Record<ColumnKey, string>>

export interface ImportRow {
  row: number
  building: string
  unitNumber: string
  floor: number
  category: string
  configuration: string
  carpetArea: number | null
  builtupArea: number | null
  owners: { name: string; mobile: string | null }[]
  certificate: { no: string; shares: number | null; from: number | null; to: number | null; issuedOn: Date | null; names: string[] } | null
  nominee: string | null
  occupancy: string
  tenant: { names: string; mobile: string | null; start: Date; end: Date; policeVerified: boolean } | null
  parking: string[]
  vehicles: string[]
  duesPaise: number
}

export interface ImportProblem { row: number; message: string }

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const HEADER_KEYS = new Map<string, ColumnKey>(IMPORT_COLUMNS.map((c) => [norm(c.header), c.key]))

const CATEGORY: Record<string, string> = { flat: 'FLAT', shop: 'SHOP', office: 'OFFICE', garage: 'GARAGE', other: 'OTHER', '': 'FLAT' }
const OCCUPANCY: Record<string, string> = { owner: 'OWNER_OCCUPIED', self: 'OWNER_OCCUPIED', family: 'OWNER_OCCUPIED', tenant: 'TENANTED', rented: 'TENANTED', vacant: 'VACANT', locked: 'VACANT', '': 'OWNER_OCCUPIED' }

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v === 'object') {
    if ('result' in v && v.result !== undefined) return cellText(v.result as ExcelJS.CellValue)
    if ('richText' in v) return v.richText.map((t) => t.text).join('')
    if ('text' in v) return String(v.text)
  }
  return String(v).trim()
}

/** The rows of the first sheet, by column key. Unknown columns are ignored; the header row can be anywhere in the first 5 rows. */
export async function readSheet(buffer: Buffer): Promise<{ rowNumber: number; raw: RawRow }[]> {
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(buffer as unknown as ArrayBuffer)
  } catch {
    throw fail('invalid', 'This is not an Excel file (.xlsx). Download the template and fill that in')
  }
  const ws = wb.worksheets[0]
  if (!ws) throw fail('invalid', 'The file has no sheet')
  let headerRow = 0
  let columns = new Map<number, ColumnKey>()
  for (let r = 1; r <= Math.min(5, ws.rowCount); r++) {
    const found = new Map<number, ColumnKey>()
    ws.getRow(r).eachCell((cell, col) => { const k = HEADER_KEYS.get(norm(cellText(cell.value))); if (k) found.set(col, k) })
    if (found.size > columns.size) { columns = found; headerRow = r }
  }
  if (![...columns.values()].includes('unitNumber')) throw fail('invalid', 'The sheet needs a "Unit no." column. Download the template and fill that in')
  const out: { rowNumber: number; raw: RawRow }[] = []
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const raw: RawRow = {}
    for (const [col, key] of columns) raw[key] = cellText(ws.getRow(r).getCell(col).value)
    if (Object.values(raw).some((v) => v)) out.push({ rowNumber: r, raw })
  }
  return out
}

const num = (v: string | undefined) => {
  if (!v) return null
  const n = Number(v.replace(/[,₹\s]/g, ''))
  return Number.isFinite(n) ? n : NaN
}
const list = (v: string | undefined, sep: RegExp) => (v ?? '').split(sep).map((s) => s.trim()).filter(Boolean)

/** Checks one row; returns the problems found (by row number) or the row ready to import. */
export function parseRow(rowNumber: number, raw: RawRow): { row?: ImportRow; problems: ImportProblem[] } {
  const problems: ImportProblem[] = []
  const bad = (message: string) => problems.push({ row: rowNumber, message })
  const building = raw.building?.trim() ?? ''
  const unitNumber = raw.unitNumber?.trim() ?? ''
  if (!building) bad('Building is missing')
  if (!unitNumber) bad('Unit no. is missing')
  const floor = num(raw.floor)
  if (floor === null || Number.isNaN(floor) || !Number.isInteger(floor)) bad('Floor must be a whole number (0 for ground)')
  const category = CATEGORY[norm(raw.category ?? '')]
  if (!category) bad(`Type "${raw.category}" is not one of Flat, Shop, Office, Garage, Other`)
  const occupancy = OCCUPANCY[norm(raw.occupancy ?? '')]
  if (!occupancy) bad(`Occupied by "${raw.occupancy}" is not one of Owner, Tenant, Vacant`)
  const carpetArea = num(raw.carpetArea)
  const builtupArea = num(raw.builtupArea)
  if (Number.isNaN(carpetArea) || Number.isNaN(builtupArea)) bad('Areas must be numbers')

  const phone = (v: string | undefined, label: string) => {
    const p = normalizePhone(v)
    if (!p.ok) { bad(`${label} is not a valid mobile number`); return null }
    return p.value
  }
  const owners = [raw.owner1, raw.owner2, raw.owner3].map((n) => n?.trim() ?? '').filter(Boolean).map((name, i) => ({ name, mobile: i === 0 ? phone(raw.owner1Mobile, 'Owner 1 mobile') : null }))

  let certificate: ImportRow['certificate'] = null
  if (raw.certificateNo) {
    const date = raw.certificateDate ? parseDate(raw.certificateDate) : null
    if (raw.certificateDate && !date) bad('Certificate issued on is not a date (use 31/03/2024)')
    const [shares, from, to] = [num(raw.shares), num(raw.distinctiveFrom), num(raw.distinctiveTo)]
    if ([shares, from, to].some((n) => Number.isNaN(n))) bad('Shares and distinctive numbers must be numbers')
    const names = raw.certificateNames ? list(raw.certificateNames, /;|\n/) : owners.map((o) => o.name)
    if (names.length === 0) bad('Give the names on the certificate, or the owners')
    certificate = { no: raw.certificateNo.trim(), shares, from, to, issuedOn: date, names }
  }

  let tenant: ImportRow['tenant'] = null
  if (raw.tenant?.trim()) {
    const start = raw.rentStart ? parseDate(raw.rentStart) : null
    const end = raw.rentEnd ? parseDate(raw.rentEnd) : null
    if (!start || !end) bad('A tenant needs the rent agreement from and till dates (31/03/2024)')
    else if (end < start) bad('Rent agreement till is before from')
    else tenant = { names: raw.tenant.trim(), mobile: phone(raw.tenantMobile, 'Tenant mobile'), start, end, policeVerified: /^(y|yes|done|true|1)$/i.test(raw.policeVerified ?? '') }
  }

  const dues = num(raw.dues)
  if (Number.isNaN(dues)) bad('Dues must be an amount')

  if (problems.length > 0) return { problems }
  return {
    problems,
    row: {
      row: rowNumber, building, unitNumber, floor: floor!, category, configuration: raw.configuration?.trim() ?? '', carpetArea, builtupArea,
      owners, certificate, nominee: raw.nominee?.trim() || null, occupancy: tenant && occupancy === 'OWNER_OCCUPIED' ? 'TENANTED' : occupancy, tenant,
      parking: list(raw.parking, /,|;/).map((s) => s.toUpperCase()), vehicles: list(raw.vehicles, /,|;/).map((s) => s.replace(/[\s-]/g, '').toUpperCase()),
      duesPaise: Math.round((dues ?? 0) * 100),
    },
  }
}

export interface ImportCheck { rows: ImportRow[]; problems: ImportProblem[]; buildings: string[] }

export async function checkImport(buffer: Buffer): Promise<ImportCheck> {
  const sheet = await readSheet(buffer)
  if (sheet.length === 0) throw fail('invalid', 'The sheet has no rows under the headings')
  if (sheet.length > 5000) throw fail('invalid', 'At most 5,000 units in one file')
  const rows: ImportRow[] = []
  const problems: ImportProblem[] = []
  const seen = new Map<string, number>()
  const certs = new Map<string, number>()
  for (const { rowNumber, raw } of sheet) {
    const r = parseRow(rowNumber, raw)
    problems.push(...r.problems)
    if (!r.row) continue
    const key = `${norm(r.row.building)}|${norm(r.row.unitNumber)}`
    if (seen.has(key)) problems.push({ row: rowNumber, message: `Unit ${r.row.unitNumber} is also on row ${seen.get(key)}` })
    seen.set(key, rowNumber)
    if (r.row.certificate) {
      if (certs.has(r.row.certificate.no)) problems.push({ row: rowNumber, message: `Share certificate ${r.row.certificate.no} is also on row ${certs.get(r.row.certificate.no)}` })
      certs.set(r.row.certificate.no, rowNumber)
    }
    rows.push(r.row)
  }
  return { rows, problems, buildings: [...new Set(rows.map((r) => r.building))] }
}

async function importRow(tx: SocietyTx, societyId: string, buildingId: string, r: ImportRow, slots: Map<string, string>) {
  const unitData = {
    floorNumber: r.floor, category: r.category, configuration: r.configuration, carpetAreaSqft: r.carpetArea, builtupAreaSqft: r.builtupArea,
    occupancy: r.occupancy, openingBalancePaise: r.duesPaise, billingMobile: r.owners[0]?.mobile ?? undefined,
  }
  const existing = await tx.unit.findFirst({ where: { buildingId, unitNumber: r.unitNumber } })
  const unit = existing
    ? await tx.unit.update({ where: { id: existing.id }, data: unitData })
    : await tx.unit.create({ data: { ...unitData, societyId, buildingId, unitNumber: r.unitNumber } })

  // Owners only when the unit has none yet, so a second import never doubles them
  if (r.owners.length > 0 && (await tx.ownership.count({ where: { unitId: unit.id, toDate: null } })) === 0) {
    await tx.ownership.createMany({ data: r.owners.map((o, i) => ({ societyId, unitId: unit.id, name: o.name, mobile: o.mobile, holderOrder: i + 1 })) })
  }
  if (r.certificate) {
    const c = r.certificate
    const data = { unitId: unit.id, sharesCount: c.shares, distinctiveFrom: c.from, distinctiveTo: c.to, issuedOn: c.issuedOn, lastUpdatedOn: c.issuedOn, holderNames: c.names }
    const cert = await tx.shareCertificate.findFirst({ where: { certificateNo: c.no } })
    if (cert) await tx.shareCertificate.update({ where: { id: cert.id }, data })
    else await tx.shareCertificate.create({ data: { ...data, societyId, certificateNo: c.no } })
  }
  if (r.nominee && (await tx.nomination.count({ where: { unitId: unit.id, nomineeName: r.nominee } })) === 0) {
    await tx.nomination.create({ data: { societyId, unitId: unit.id, nomineeName: r.nominee } })
  }
  if (r.tenant) {
    const t = r.tenant
    const same = await tx.rentAgreement.findFirst({ where: { unitId: unit.id, startDate: t.start, endDate: t.end } })
    const data = { tenantNames: t.names, tenantMobile: t.mobile, policeVerified: t.policeVerified }
    if (same) await tx.rentAgreement.update({ where: { id: same.id }, data })
    else await tx.rentAgreement.create({ data: { ...data, societyId, unitId: unit.id, startDate: t.start, endDate: t.end } })
  }
  for (const code of r.parking) {
    let slotId = slots.get(code)
    if (!slotId) {
      slotId = (await tx.parkingSlot.create({ data: { societyId, code } })).id
      slots.set(code, slotId)
    }
    const current = await tx.parkingAllotment.findFirst({ where: { slotId, toDate: null } })
    if (!current) await tx.parkingAllotment.create({ data: { societyId, slotId, unitId: unit.id } })
  }
  for (const registrationNo of r.vehicles) {
    const v = await tx.vehicle.findFirst({ where: { registrationNo } })
    if (v) await tx.vehicle.update({ where: { id: v.id }, data: { unitId: unit.id, isActive: true } })
    else await tx.vehicle.create({ data: { societyId, unitId: unit.id, registrationNo, kind: 'CAR' } })
  }
  return !existing
}

export async function runImport(db: SocietyDb, actor: { societyId: string; userId: string }, check: ImportCheck) {
  if (check.problems.length > 0) throw fail('invalid', 'Fix the problems listed in the preview first')
  const result = await transaction(db, async (tx) => {
    const buildingIds = new Map<string, string>()
    let sequence = await tx.building.count()
    for (const name of check.buildings) {
      const floors = Math.max(0, ...check.rows.filter((r) => r.building === name).map((r) => r.floor))
      const found = await tx.building.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } })
      const b = found
        ? await tx.building.update({ where: { id: found.id }, data: { totalFloors: Math.max(found.totalFloors, floors) } })
        : await tx.building.create({ data: { societyId: actor.societyId, name, totalFloors: floors, sequence: sequence++ } })
      buildingIds.set(name, b.id)
    }
    const slots = new Map((await tx.parkingSlot.findMany({ select: { id: true, code: true } })).map((s) => [s.code, s.id]))
    let created = 0
    for (const r of check.rows) if (await importRow(tx, actor.societyId, buildingIds.get(r.building)!, r, slots)) created++
    return { created, updated: check.rows.length - created }
  }, { timeout: 120_000, maxWait: 10_000 })
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'import', entityId: actor.societyId, action: 'imported', newValues: { ...result, rows: check.rows.length } })
  return result
}

/** The template: headings, one example row, and a second sheet explaining the columns. */
export async function importTemplate(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Units')
  ws.columns = IMPORT_COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width }))
  ws.getRow(1).font = { bold: true }
  ws.views = [{ state: 'frozen', ySplit: 1, xSplit: 2 }]
  ws.addRow(Object.fromEntries(IMPORT_COLUMNS.map((c) => [c.key, c.example])))
  const help = wb.addWorksheet('How to fill')
  help.columns = [{ header: 'Column', key: 'h', width: 28 }, { header: 'Required', key: 'r', width: 10 }, { header: 'How to fill it', key: 'n', width: 60 }]
  help.getRow(1).font = { bold: true }
  for (const c of IMPORT_COLUMNS) help.addRow({ h: c.header, r: 'required' in c && c.required ? 'Yes' : '', n: 'note' in c ? c.note : '' })
  help.addRow({})
  help.addRow({ h: 'Dates', n: 'Write dates as 31/03/2024' })
  help.addRow({ h: 'One row per unit', n: 'Delete the example row. Importing the same file again updates the units instead of adding them twice' })
  return Buffer.from(await wb.xlsx.writeBuffer())
}
