import { z } from 'zod'
import { normalizePhone, PHONE_ERROR } from '@/lib/phone'
import { parseDate } from '@/lib/record-kinds'
import { OCCUPANCY_VALUES, UNIT_CATEGORY_VALUES } from '@/lib/status'

/**
 * Buildings and units: the forms' schemas and the generator that lays out a building's units from a few numbers
 * ("7 floors, 4 flats a floor, shops on the ground floor"). Client-safe, so the setup screen previews exactly what the
 * server will create.
 */

const area = z.union([z.literal(''), z.null(), z.coerce.number().positive('Area must be more than 0').max(100_000)]).optional()
  .transform((v) => (v === '' || v == null ? null : v))

export const GeneratorSchema = z.object({
  name: z.string().trim().min(1, 'Enter the building or wing name').max(40),
  totalFloors: z.coerce.number().int().min(0, 'Floors cannot be negative').max(80, 'At most 80 floors'),
  unitsPerFloor: z.coerce.number().int().min(0).max(30, 'At most 30 units a floor'),
  groundFloorUnits: z.coerce.number().int().min(0).max(50).default(0),
  groundFloorCategory: z.enum(UNIT_CATEGORY_VALUES).default('SHOP'),
  /** Put the building name in front of the number: A-101 instead of 101 */
  prefixWithBuilding: z.boolean().default(true),
  configuration: z.string().trim().max(30).default(''),
  carpetAreaSqft: area,
})
export type GeneratorInput = z.input<typeof GeneratorSchema>
export type GeneratorSpec = z.output<typeof GeneratorSchema>

export interface PlannedUnit {
  unitNumber: string
  floorNumber: number
  category: string
  configuration: string
  carpetAreaSqft: number | null
}

/** Flats numbered floor × 100 + position (101, 102 … 704); ground-floor units G1, G2 … (shops by default). */
export function generateUnits(spec: GeneratorSpec): PlannedUnit[] {
  const prefix = spec.prefixWithBuilding ? `${spec.name}-` : ''
  const out: PlannedUnit[] = []
  for (let i = 1; i <= spec.groundFloorUnits; i++) {
    out.push({ unitNumber: `${prefix}G${i}`, floorNumber: 0, category: spec.groundFloorCategory, configuration: spec.groundFloorCategory === 'FLAT' ? spec.configuration : '', carpetAreaSqft: null })
  }
  for (let floor = 1; floor <= spec.totalFloors; floor++) {
    for (let n = 1; n <= spec.unitsPerFloor; n++) {
      out.push({ unitNumber: `${prefix}${floor * 100 + n}`, floorNumber: floor, category: 'FLAT', configuration: spec.configuration, carpetAreaSqft: spec.carpetAreaSqft ?? null })
    }
  }
  return out
}

const optionalDate = z.union([z.literal(''), z.null(), z.string()]).optional().transform((v, ctx) => {
  if (!v) return null
  const d = parseDate(v)
  if (!d) { ctx.addIssue({ code: 'custom', message: 'Enter a valid date' }); return z.NEVER }
  return d
})

export const UnitSchema = z.object({
  buildingId: z.string().min(1, 'Choose the building'),
  unitNumber: z.string().trim().min(1, 'Enter the unit number').max(30),
  floorNumber: z.coerce.number().int().min(-5).max(100),
  category: z.enum(UNIT_CATEGORY_VALUES),
  configuration: z.string().trim().max(30).default(''),
  carpetAreaSqft: area,
  builtupAreaSqft: area,
  agreementAreaSqft: area,
  occupancy: z.enum(OCCUPANCY_VALUES).default('OWNER_OCCUPIED'),
  occupiedSince: optionalDate,
  billingName: z.string().trim().max(120).optional().transform((v) => v || null),
  billingMobile: z.string().optional().transform((v, ctx) => {
    const p = normalizePhone(v)
    if (!p.ok) { ctx.addIssue({ code: 'custom', message: PHONE_ERROR }); return z.NEVER }
    return p.value
  }),
  /** Dues brought forward, in rupees (negative = paid in advance) */
  openingBalance: z.union([z.literal(''), z.coerce.number()]).optional().transform((v) => (v === '' || v == null ? 0 : Math.round(v * 100))),
  notes: z.string().trim().max(2000).optional().transform((v) => v || null),
})
export type UnitInput = z.input<typeof UnitSchema>

/** UnitSchema's output as columns of the units table. */
export function unitColumns(data: z.output<typeof UnitSchema>) {
  const { openingBalance, ...rest } = data
  return { ...rest, openingBalancePaise: openingBalance }
}

export const floorLabel = (floor: number) => (floor === 0 ? 'Ground' : floor < 0 ? `Basement ${-floor}` : `Floor ${floor}`)
