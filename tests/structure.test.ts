import { describe, expect, it } from 'vitest'
import { GeneratorSchema, generateUnits } from '@/lib/structure'
import { parseDate, recordSchema } from '@/lib/record-kinds'
import { parseRow } from '@/lib/import'

describe('building generator', () => {
  it('numbers flats floor × 100 and ground-floor shops G1…', () => {
    const units = generateUnits(GeneratorSchema.parse({ name: 'A', totalFloors: 2, unitsPerFloor: 3, groundFloorUnits: 2 }))
    expect(units.map((u) => u.unitNumber)).toEqual(['A-G1', 'A-G2', 'A-101', 'A-102', 'A-103', 'A-201', 'A-202', 'A-203'])
    expect(units[0]).toMatchObject({ floorNumber: 0, category: 'SHOP' })
    expect(units[2]).toMatchObject({ floorNumber: 1, category: 'FLAT' })
  })
  it('can leave out the building name', () => {
    const units = generateUnits(GeneratorSchema.parse({ name: 'B', totalFloors: 1, unitsPerFloor: 2, prefixWithBuilding: false }))
    expect(units.map((u) => u.unitNumber)).toEqual(['101', '102'])
  })
})

describe('dates as people type them', () => {
  it('reads Indian and ISO formats and refuses impossible dates', () => {
    for (const s of ['2024-03-31', '31/03/2024', '31-03-2024', '31.03.2024']) expect(parseDate(s)?.toISOString().slice(0, 10)).toBe('2024-03-31')
    expect(parseDate('31/02/2024')).toBeNull()
    expect(parseDate('March 2024')).toBeNull()
  })
})

describe('record forms', () => {
  it('keeps money in paise and names as a list', () => {
    const rent = recordSchema('rent').safeParse({ tenantNames: 'Ravi Kumar', startDate: '01/04/2026', endDate: '31/03/2027', monthlyRentPaise: '25000' })
    expect(rent.success).toBe(true)
    if (rent.success) expect(rent.data.monthlyRentPaise).toBe(2_500_000)
    const cert = recordSchema('certificate').safeParse({ certificateNo: '12', holderNames: 'Ramesh Patil\nSunita Patil\n' })
    expect(cert.success && cert.data.holderNames).toEqual(['Ramesh Patil', 'Sunita Patil'])
  })
  it('tidies vehicle numbers', () => {
    const v = recordSchema('vehicle').safeParse({ registrationNo: 'mh 01-ab 1234' })
    expect(v.success && v.data.registrationNo).toBe('MH01AB1234')
  })
})

describe('Excel import rows', () => {
  const base = { building: 'A', unitNumber: 'A-101', floor: '1', owner1: 'Ramesh Patil', owner2: 'Sunita Patil', certificateNo: '12' }
  it('reads a filled row, with certificate names defaulting to the owners', () => {
    const { row, problems } = parseRow(2, { ...base, parking: 'p12, p13', vehicles: 'mh01 ab 1234', dues: '1,500' })
    expect(problems).toEqual([])
    expect(row).toMatchObject({ category: 'FLAT', occupancy: 'OWNER_OCCUPIED', parking: ['P12', 'P13'], vehicles: ['MH01AB1234'], duesPaise: 150000 })
    expect(row?.certificate?.names).toEqual(['Ramesh Patil', 'Sunita Patil'])
  })
  it('marks a unit with a tenant as tenanted, and needs the agreement dates', () => {
    expect(parseRow(3, { ...base, tenant: 'Ravi', rentStart: '01/04/2026', rentEnd: '31/03/2027' }).row?.occupancy).toBe('TENANTED')
    expect(parseRow(3, { ...base, tenant: 'Ravi' }).problems[0].message).toMatch(/rent agreement/)
  })
  it('reports every problem of a row by its number', () => {
    const { row, problems } = parseRow(7, { building: 'A', floor: 'one', category: 'Bungalow', owner1Mobile: '123' })
    expect(row).toBeUndefined()
    expect(problems.map((p) => p.row)).toEqual(Array(problems.length).fill(7))
    expect(problems.map((p) => p.message)).toEqual(['Unit no. is missing', 'Floor must be a whole number (0 for ground)', expect.stringMatching(/^Type "Bungalow"/)])
  })
})
