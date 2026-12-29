import { z } from 'zod'
import { categoryLabel, UNIT_CATEGORIES } from '@/lib/status'
import { AREA_BASES, areaOf } from '@/lib/unit-area'
import { HEAD_PURPOSES, type HeadPurpose } from './sharing-rules'

/**
 * Bill heads: the charges on a maintenance bill, set up by each society (nothing about rates is fixed in code).
 * Every rate is per month; a quarterly bill multiplies it by 3. This file is the one place a head's amount for a unit
 * is worked out, for the bill run, the live preview on the bill heads page and the tests. Client-safe.
 */

export const HEAD_METHODS = [
  { value: 'PER_SQFT', label: 'Per sq ft of area', hint: 'Insurance, major repairs, sinking fund: rate a month × the unit\'s area' },
  { value: 'FIXED', label: 'Fixed per unit', hint: 'The same amount a month for every unit it applies to' },
  { value: 'BY_CATEGORY', label: 'By unit type', hint: 'A different amount a month for flats, shops, offices …' },
  { value: 'BY_CONFIGURATION', label: 'By configuration', hint: 'A different amount a month for 1 BHK, 2 BHK …' },
  { value: 'PER_PARKING_SLOT', label: 'Per parking slot', hint: 'Amount a month for each chargeable slot allotted to the unit' },
  { value: 'PERCENT_OF_HEADS', label: 'Percentage of other heads', hint: 'Non-occupancy charges: a % of service charges, often only for units given on rent' },
  { value: 'MANUAL', label: 'Entered on each bill', hint: 'One-off charges: the amount is typed on the draft bill' },
] as const
export type HeadMethod = (typeof HEAD_METHODS)[number]['value']
export const headMethodLabel = (m: string) => HEAD_METHODS.find((x) => x.value === m)?.label ?? m

export { AREA_BASES }

/** A head as stored (rates in paise). */
export interface Head {
  id: string
  name: string
  /** What it is for (lib/billing/sharing-rules.ts); null on heads made before this was asked */
  purpose: string | null
  method: string
  ratePaise: number | null
  areaBasis: string | null
  rates: Record<string, number> | null
  percent: number | null
  baseHeadIds: string[]
  categories: string[]
  onlyTenanted: boolean
  sequence: number
  isActive: boolean
}

/** What a head needs to know about a unit. */
export interface BillableUnit {
  category: string
  configuration: string
  occupancy: string
  carpetAreaSqft: number | null
  builtupAreaSqft: number | null
  agreementAreaSqft: number | null
  /** Current chargeable parking allotments */
  parkingSlots: number
}

export interface Line {
  headId: string | null
  name: string
  amountPaise: number
  basis: string
}

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const times = (months: number) => (months > 1 ? ` × ${months} months` : '')


export const headApplies = (head: Head, unit: BillableUnit) =>
  head.isActive && (head.categories.length === 0 || head.categories.includes(unit.category)) && (!head.onlyTenanted || unit.occupancy === 'TENANTED')

/**
 * The lines of one unit's bill for a period of `months` months. Heads that come to nothing are left out; a percentage
 * head is worked out after the heads it is a percentage of. `round` rounds each line to whole rupees.
 * `problems` lists what stopped a head being charged (a unit with no area), so the draft can say so.
 */
export function computeLines(heads: Head[], unit: BillableUnit, months: number, round = true): { lines: Line[]; problems: string[] } {
  const done = new Map<string, Line>()
  const problems: string[] = []
  const finish = (paise: number) => (round ? Math.round(paise / 100) * 100 : Math.round(paise))
  const ordered = [...heads].sort((a, b) => a.sequence - b.sequence)

  for (const head of ordered.filter((h) => h.method !== 'PERCENT_OF_HEADS')) {
    if (!headApplies(head, unit)) continue
    let amount = 0
    let basis = ''
    switch (head.method) {
      case 'PER_SQFT': {
        const sqft = areaOf(unit, head.areaBasis)
        if (!sqft) { problems.push(`${head.name}: no area recorded`); continue }
        amount = sqft * (head.ratePaise ?? 0) * months
        basis = `${sqft} sq ft × ${rupees(head.ratePaise ?? 0)}${times(months)}`
        break
      }
      case 'FIXED':
        amount = (head.ratePaise ?? 0) * months
        basis = `${rupees(head.ratePaise ?? 0)} a month${times(months)}`
        break
      case 'BY_CATEGORY':
      case 'BY_CONFIGURATION': {
        const key = head.method === 'BY_CATEGORY' ? unit.category : unit.configuration
        const rate = head.rates?.[key] ?? head.rates?.['*'] ?? 0
        amount = rate * months
        basis = `${head.method === 'BY_CATEGORY' ? categoryLabel(key) : key || 'Unit'}: ${rupees(rate)} a month${times(months)}`
        break
      }
      case 'PER_PARKING_SLOT':
        amount = unit.parkingSlots * (head.ratePaise ?? 0) * months
        basis = `${unit.parkingSlots} slot${unit.parkingSlots === 1 ? '' : 's'} × ${rupees(head.ratePaise ?? 0)}${times(months)}`
        break
      default: // MANUAL: typed on the draft bill
        continue
    }
    const amountPaise = finish(amount)
    if (amountPaise !== 0) done.set(head.id, { headId: head.id, name: head.name, amountPaise, basis })
  }

  for (const head of ordered.filter((h) => h.method === 'PERCENT_OF_HEADS')) {
    if (!headApplies(head, unit)) continue
    const base = head.baseHeadIds.reduce((s, id) => s + (done.get(id)?.amountPaise ?? 0), 0)
    const amountPaise = finish((base * (head.percent ?? 0)) / 100)
    if (amountPaise !== 0) done.set(head.id, { headId: head.id, name: head.name, amountPaise, basis: `${head.percent}% of ${rupees(base)}` })
  }

  // In the order the society set, whatever order they were worked out in
  const lines = ordered.map((h) => done.get(h.id)).filter((l): l is Line => !!l)
  return { lines, problems }
}

// ── Validation of the bill heads form ────────────────────────────────────────

const paise = (label: string) => z.coerce.number({ message: `${label} must be an amount` }).min(0, `${label} cannot be negative`).transform((r) => Math.round(r * 100))

/** A head as the form sends it (amounts in rupees). */
export const HeadSchema = z
  .object({
    name: z.string().trim().min(1, 'Name the bill head').max(80, 'The name is too long'),
    purpose: z.enum(HEAD_PURPOSES.map((p) => p.value) as [HeadPurpose, ...HeadPurpose[]], { message: 'Choose what the charge is for' }),
    method: z.enum(HEAD_METHODS.map((m) => m.value) as [HeadMethod, ...HeadMethod[]], { message: 'Choose how the amount is worked out' }),
    rate: z.union([paise('Rate'), z.null()]).optional(),
    areaBasis: z.enum(['CARPET', 'BUILTUP', 'AGREEMENT']).nullable().optional(),
    rates: z.record(z.string(), paise('Rate')).nullable().optional(),
    percent: z.coerce.number().min(0, 'The percentage cannot be negative').max(100, 'The percentage cannot be more than 100').nullable().optional(),
    baseHeadIds: z.array(z.string()).default([]),
    categories: z.array(z.enum(UNIT_CATEGORIES.map((c) => c.value) as [string, ...string[]])).default([]),
    onlyTenanted: z.boolean().default(false),
    isActive: z.boolean().default(true),
  })
  .superRefine((h, ctx) => {
    const need = (ok: boolean, message: string) => { if (!ok) ctx.addIssue({ code: 'custom', message }) }
    if (h.method === 'PER_SQFT' || h.method === 'FIXED' || h.method === 'PER_PARKING_SLOT') need(h.rate != null && h.rate > 0, 'Enter the rate a month')
    if (h.method === 'BY_CATEGORY' || h.method === 'BY_CONFIGURATION') need(!!h.rates && Object.values(h.rates).some((v) => v > 0), 'Enter at least one amount')
    if (h.method === 'PERCENT_OF_HEADS') {
      need(h.percent != null && h.percent > 0, 'Enter the percentage')
      need(h.baseHeadIds.length > 0, 'Choose the heads it is a percentage of')
    }
  })
  .transform((h) => ({
    name: h.name,
    purpose: h.purpose,
    method: h.method,
    ratePaise: ['PER_SQFT', 'FIXED', 'PER_PARKING_SLOT'].includes(h.method) ? (h.rate ?? null) : null,
    areaBasis: h.method === 'PER_SQFT' ? (h.areaBasis ?? 'CARPET') : null,
    rates: h.method === 'BY_CATEGORY' || h.method === 'BY_CONFIGURATION' ? Object.fromEntries(Object.entries(h.rates ?? {}).filter(([, v]) => v > 0)) : null,
    percent: h.method === 'PERCENT_OF_HEADS' ? (h.percent ?? null) : null,
    baseHeadIds: h.method === 'PERCENT_OF_HEADS' ? h.baseHeadIds : [],
    categories: h.categories,
    onlyTenanted: h.onlyTenanted,
    isActive: h.isActive,
  }))
export type HeadInput = z.infer<typeof HeadSchema>
