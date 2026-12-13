import { beforeEach, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import { IMPORT_COLUMNS, checkImport, importTemplate, runImport } from '@/lib/import'
import { describeDb, resetDb, seedSociety } from './helpers/db'

type Row = Partial<Record<(typeof IMPORT_COLUMNS)[number]['key'], string | number>>

async function workbook(rows: Row[]) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Units')
  ws.columns = IMPORT_COLUMNS.map((c) => ({ header: c.header, key: c.key }))
  for (const r of rows) ws.addRow(r)
  return Buffer.from(await wb.xlsx.writeBuffer())
}

const ROWS: Row[] = [
  { building: 'Tower 1', unitNumber: 'T1-101', floor: 1, carpetArea: 650, owner1: 'Ramesh Patil', owner1Mobile: '9820012345', owner2: 'Sunita Patil', certificateNo: '1', shares: 5, distinctiveFrom: 1, distinctiveTo: 5, certificateDate: '15/06/1998', nominee: 'Amit Patil', parking: 'P1', vehicles: 'MH01AB1234', dues: 2500 },
  { building: 'Tower 1', unitNumber: 'T1-102', floor: 1, carpetArea: 650, owner1: 'Kavita Shah', certificateNo: '2', tenant: 'Ravi Kumar', rentStart: '01/04/2026', rentEnd: '31/03/2027', policeVerified: 'Yes' },
  { building: 'Tower 1', unitNumber: 'T1-G1', floor: 0, category: 'Shop', owner1: 'Mehta Traders', occupancy: 'Vacant' },
]

describeDb('importing a society from Excel', () => {
  beforeEach(resetDb)

  it('lists problems by row and imports nothing until they are fixed', async () => {
    const check = await checkImport(await workbook([...ROWS, { building: 'Tower 1', unitNumber: 'T1-101', floor: 'x' }]))
    expect(check.problems.map((p) => p.row)).toEqual([5])
    const { db, society, user } = await seedSociety({ units: 0 })
    await expect(runImport(db, { societyId: society.id, userId: user.id }, check)).rejects.toThrow(/problems/)
    expect(await db.unit.count()).toBe(0)
  })

  it('creates the units with their records, and a second import updates instead of doubling', async () => {
    const { db, society, user } = await seedSociety({ units: 0 })
    const actor = { societyId: society.id, userId: user.id }
    const file = await workbook(ROWS)
    expect(await runImport(db, actor, await checkImport(file))).toEqual({ created: 3, updated: 0 })

    const unit = await db.unit.findFirstOrThrow({ where: { unitNumber: 'T1-101' }, include: { owners: true, certificates: true, nominations: true, allotments: true, vehicles: true } })
    expect(unit.owners.map((o) => o.name)).toEqual(['Ramesh Patil', 'Sunita Patil'])
    expect(unit.certificates[0].holderNames).toEqual(['Ramesh Patil', 'Sunita Patil'])
    expect(unit.openingBalancePaise).toBe(250000)
    expect(unit.nominations).toHaveLength(1)
    expect(unit.allotments).toHaveLength(1)
    expect(unit.vehicles[0].registrationNo).toBe('MH01AB1234')
    expect((await db.unit.findFirstOrThrow({ where: { unitNumber: 'T1-102' } })).occupancy).toBe('TENANTED')
    expect((await db.unit.findFirstOrThrow({ where: { unitNumber: 'T1-G1' } })).category).toBe('SHOP')

    expect(await runImport(db, actor, await checkImport(file))).toEqual({ created: 0, updated: 3 })
    expect(await db.unit.count()).toBe(3)
    expect(await db.ownership.count()).toBe(4)
    expect(await db.rentAgreement.count()).toBe(1)
    expect(await db.parkingSlot.count()).toBe(1)
    expect(await db.building.count()).toBe(2) // the seeded A, and Tower 1
  })

  it('offers a template that its own check accepts once the example is filled in', async () => {
    const check = await checkImport(await importTemplate())
    expect(check.problems).toEqual([])
    expect(check.rows).toHaveLength(1)
  })
})
