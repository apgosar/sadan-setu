import { formatDate, formatNumber, formatRupees } from '@/lib/format'
import { areaBasisLabel, areaOf, type UnitAreas } from '@/lib/unit-area'

/**
 * Redevelopment offers, worked out unit by unit. Pure: the comparison screen, the PDF and the tests all call these, so
 * the numbers always agree. Money is in paise, areas in sq ft.
 *
 * For each unit under an offer:
 *  - new area   = existing area (on the offer's area basis) + the extra area offered
 *  - rent       = existing area × rent a sq ft a month, for the rent months, rising by the escalation once a year
 *  - corpus     = corpus a sq ft × the existing or the new area
 *  - other cash = shifting (out and back) + brokerage (months of rent) + hardship allowance
 *  - total      = all the cash + the extra area valued at the society's market rate a sq ft (when set)
 * Shops and offices use the offer's commercial terms where it gives them, else the same terms as flats.
 */

export const EXTRA_AREA_MODES = [
  { value: 'PERCENT', label: '% more than the existing area' },
  { value: 'FIXED', label: 'Fixed extra sq ft for every unit' },
  { value: 'BY_CONFIGURATION', label: 'New area for each configuration' },
] as const

export const CORPUS_ON = [
  { value: 'EXISTING', label: 'Existing area' },
  { value: 'NEW', label: 'New area' },
] as const

const COMMERCIAL = ['SHOP', 'OFFICE']
export const isCommercial = (category: string) => COMMERCIAL.includes(category)

/** The terms of one offer (as stored; money in paise). */
export interface OfferTerms {
  id: string
  developerName: string
  areaBasis: string
  extraAreaMode: string
  extraAreaPercent: number | null
  extraAreaSqft: number | null
  newAreaByConfiguration: Record<string, number> | null
  rentPerSqftPaise: number
  rentMonths: number
  rentEscalationPercent: number
  corpusPerSqftPaise: number
  corpusOn: string
  shiftingPaise: number
  brokerageMonths: number
  hardshipPaise: number
  commercialExtraAreaPercent: number | null
  commercialRentPerSqftPaise: number | null
  commercialCorpusPerSqftPaise: number | null
  parkingPerUnit: number | null
  constructionMonths: number | null
  delayPenaltyPaise: number | null
  bankGuaranteePaise: number | null
  validUntil: string | null
  amenities: string | null
}

export interface CompareUnit extends UnitAreas {
  id: string
  label: string
  category: string
  configuration: string
}

export interface UnitOutcome {
  unitId: string
  existingSqft: number
  extraSqft: number
  newSqft: number
  extraValuePaise: number
  monthlyRentPaise: number
  rentPaise: number
  corpusPaise: number
  shiftingPaise: number
  brokeragePaise: number
  hardshipPaise: number
  cashPaise: number
  totalPaise: number
  /** Why the unit could not be worked out (no area recorded, no area offered for its configuration) */
  problem: string | null
}

const sqft2 = (n: number) => Math.round(n * 100) / 100

/** Rent over the whole period: the monthly rent goes up by the escalation at the start of each new year. */
export function totalRent(monthlyPaise: number, months: number, escalationPercent: number): number {
  let total = 0
  for (let year = 0; year * 12 < months; year++) {
    const monthsThisYear = Math.min(12, months - year * 12)
    total += Math.round(monthlyPaise * (1 + escalationPercent / 100) ** year) * monthsThisYear
  }
  return total
}

const empty = (unitId: string, problem: string): UnitOutcome => ({
  unitId, existingSqft: 0, extraSqft: 0, newSqft: 0, extraValuePaise: 0, monthlyRentPaise: 0, rentPaise: 0, corpusPaise: 0,
  shiftingPaise: 0, brokeragePaise: 0, hardshipPaise: 0, cashPaise: 0, totalPaise: 0, problem,
})

/** What one unit gets under one offer. */
export function unitOutcome(offer: OfferTerms, unit: CompareUnit, marketRatePaise: number | null): UnitOutcome {
  const existing = areaOf(unit, offer.areaBasis)
  if (!existing || existing <= 0) return empty(unit.id, `No ${areaBasisLabel(offer.areaBasis).toLowerCase()} recorded`)
  const commercial = isCommercial(unit.category)

  let extra: number
  let problem: string | null = null
  if (commercial && offer.commercialExtraAreaPercent != null) extra = (existing * offer.commercialExtraAreaPercent) / 100
  else if (offer.extraAreaMode === 'FIXED') extra = offer.extraAreaSqft ?? 0
  else if (offer.extraAreaMode === 'BY_CONFIGURATION') {
    const offered = offer.newAreaByConfiguration?.[unit.configuration] ?? offer.newAreaByConfiguration?.['*']
    if (offered == null) {
      extra = 0
      problem = `No new area offered for ${unit.configuration || 'this unit'}`
    } else extra = offered - existing // can be less than today: shown as it is
  } else extra = (existing * (offer.extraAreaPercent ?? 0)) / 100
  extra = sqft2(extra)
  const newSqft = sqft2(existing + extra)

  const rentRate = commercial && offer.commercialRentPerSqftPaise != null ? offer.commercialRentPerSqftPaise : offer.rentPerSqftPaise
  const corpusRate = commercial && offer.commercialCorpusPerSqftPaise != null ? offer.commercialCorpusPerSqftPaise : offer.corpusPerSqftPaise
  const monthlyRentPaise = Math.round(existing * rentRate)
  const rentPaise = totalRent(monthlyRentPaise, offer.rentMonths, offer.rentEscalationPercent)
  const corpusPaise = Math.round(corpusRate * (offer.corpusOn === 'NEW' ? newSqft : existing))
  const shiftingPaise = offer.shiftingPaise * 2
  const brokeragePaise = Math.round(monthlyRentPaise * offer.brokerageMonths)
  const hardshipPaise = offer.hardshipPaise
  const cashPaise = rentPaise + corpusPaise + shiftingPaise + brokeragePaise + hardshipPaise
  const extraValuePaise = Math.round(extra * (marketRatePaise ?? 0))
  return {
    unitId: unit.id, existingSqft: existing, extraSqft: extra, newSqft, extraValuePaise, monthlyRentPaise, rentPaise, corpusPaise,
    shiftingPaise, brokeragePaise, hardshipPaise, cashPaise, totalPaise: cashPaise + extraValuePaise, problem,
  }
}

export interface Summary {
  units: number
  /** Units that could be worked out */
  counted: number
  existingSqft: number
  extraSqft: number
  newSqft: number
  extraValuePaise: number
  rentPaise: number
  corpusPaise: number
  otherPaise: number
  cashPaise: number
  totalPaise: number
}

export function summarise(outcomes: UnitOutcome[]): Summary {
  const ok = outcomes.filter((o) => !o.problem || o.existingSqft > 0)
  const sum = (k: keyof UnitOutcome) => ok.reduce((s, o) => s + (o[k] as number), 0)
  return {
    units: outcomes.length, counted: ok.length,
    existingSqft: sqft2(sum('existingSqft')), extraSqft: sqft2(sum('extraSqft')), newSqft: sqft2(sum('newSqft')),
    extraValuePaise: sum('extraValuePaise'), rentPaise: sum('rentPaise'), corpusPaise: sum('corpusPaise'),
    otherPaise: sum('shiftingPaise') + sum('brokeragePaise') + sum('hardshipPaise'), cashPaise: sum('cashPaise'), totalPaise: sum('totalPaise'),
  }
}

/** Which units a view covers. */
export const UNIT_GROUPS = [
  { value: 'ALL', label: 'All units', test: (u: CompareUnit) => !!u },
  { value: 'FLATS', label: 'Flats and others', test: (u: CompareUnit) => !isCommercial(u.category) },
  { value: 'COMMERCIAL', label: 'Shops and offices', test: (u: CompareUnit) => isCommercial(u.category) },
] as const
export type UnitGroup = (typeof UNIT_GROUPS)[number]['value']

/** Every offer worked out for every unit. */
export function compareOffers(offers: OfferTerms[], units: CompareUnit[], marketRatePaise: number | null) {
  return offers.map((offer) => {
    const outcomes = units.map((u) => unitOutcome(offer, u, marketRatePaise))
    return { offer, outcomes, byUnit: new Map(outcomes.map((o) => [o.unitId, o])) }
  })
}
export type Comparison = ReturnType<typeof compareOffers>

/** How an offer's extra area reads in one line. */
export function describeExtraArea(o: OfferTerms) {
  const flats =
    o.extraAreaMode === 'FIXED' ? `${formatNumber(o.extraAreaSqft ?? 0)} sq ft more` :
    o.extraAreaMode === 'BY_CONFIGURATION' ? Object.entries(o.newAreaByConfiguration ?? {}).map(([k, v]) => `${k === '*' ? 'Others' : k} ${formatNumber(v)} sq ft`).join(', ') :
    `${formatNumber(o.extraAreaPercent ?? 0)}% more`
  const shops = o.commercialExtraAreaPercent != null ? `; shops and offices ${formatNumber(o.commercialExtraAreaPercent)}% more` : ''
  return `${flats}${shops} (on ${areaBasisLabel(o.areaBasis).toLowerCase()})`
}

// ── The comparison table: one definition for the screen and the PDF ─────────

type Value = number | string | null
interface Ctx { offer: OfferTerms; summary: Summary; hasMarketRate: boolean }
export interface ComparisonRow {
  section: string
  label: string
  value: (c: Ctx) => Value
  format: 'money' | 'sqft' | 'percent' | 'number' | 'months' | 'text'
  /** Which value is best, for highlighting; none = not ranked */
  best?: 'max' | 'min'
  /** Shown only when the society has a market rate a sq ft */
  needsMarketRate?: boolean
  /** In bold: the bottom line of a section */
  strong?: boolean
}

const avg = (paise: number, s: Summary) => (s.counted ? Math.round(paise / s.counted) : 0)

export const COMPARISON_ROWS: ComparisonRow[] = [
  { section: 'New homes', label: 'Extra area offered', value: (c) => describeExtraArea(c.offer), format: 'text' },
  { section: 'New homes', label: 'New area, all units', value: (c) => c.summary.newSqft, format: 'sqft', best: 'max' },
  { section: 'New homes', label: 'Extra area, all units', value: (c) => c.summary.extraSqft, format: 'sqft', best: 'max' },
  { section: 'New homes', label: 'Extra area', value: (c) => (c.summary.existingSqft ? (c.summary.extraSqft / c.summary.existingSqft) * 100 : 0), format: 'percent', best: 'max', strong: true },
  { section: 'New homes', label: 'Parking slots per flat', value: (c) => c.offer.parkingPerUnit, format: 'number', best: 'max' },
  { section: 'Money for each unit (average)', label: 'Rent while rebuilding', value: (c) => avg(c.summary.rentPaise, c.summary), format: 'money', best: 'max' },
  { section: 'Money for each unit (average)', label: 'Corpus', value: (c) => avg(c.summary.corpusPaise, c.summary), format: 'money', best: 'max' },
  { section: 'Money for each unit (average)', label: 'Shifting, brokerage and hardship', value: (c) => avg(c.summary.otherPaise, c.summary), format: 'money', best: 'max' },
  { section: 'Money for each unit (average)', label: 'Cash in all', value: (c) => avg(c.summary.cashPaise, c.summary), format: 'money', best: 'max', strong: true },
  { section: 'Money for each unit (average)', label: 'Value of the extra area', value: (c) => avg(c.summary.extraValuePaise, c.summary), format: 'money', best: 'max', needsMarketRate: true },
  { section: 'Money for each unit (average)', label: 'Total benefit', value: (c) => avg(c.summary.totalPaise, c.summary), format: 'money', best: 'max', needsMarketRate: true, strong: true },
  { section: 'Society totals', label: 'Rent while rebuilding', value: (c) => c.summary.rentPaise, format: 'money', best: 'max' },
  { section: 'Society totals', label: 'Corpus', value: (c) => c.summary.corpusPaise, format: 'money', best: 'max' },
  { section: 'Society totals', label: 'Cash in all', value: (c) => c.summary.cashPaise, format: 'money', best: 'max', strong: true },
  { section: 'Society totals', label: 'Value of the extra area', value: (c) => c.summary.extraValuePaise, format: 'money', best: 'max', needsMarketRate: true },
  { section: 'Society totals', label: 'Total benefit', value: (c) => c.summary.totalPaise, format: 'money', best: 'max', needsMarketRate: true, strong: true },
  { section: 'Terms', label: 'Rent a sq ft a month', value: (c) => c.offer.rentPerSqftPaise, format: 'money', best: 'max' },
  { section: 'Terms', label: 'Rent for', value: (c) => c.offer.rentMonths, format: 'months', best: 'max' },
  { section: 'Terms', label: 'Rent goes up each year', value: (c) => c.offer.rentEscalationPercent, format: 'percent', best: 'max' },
  { section: 'Terms', label: 'Corpus a sq ft', value: (c) => c.offer.corpusPerSqftPaise, format: 'money', best: 'max' },
  { section: 'Terms', label: 'New homes in', value: (c) => c.offer.constructionMonths, format: 'months', best: 'min' },
  { section: 'Terms', label: 'Penalty a month if late, per unit', value: (c) => c.offer.delayPenaltyPaise, format: 'money', best: 'max' },
  { section: 'Terms', label: 'Bank guarantee', value: (c) => c.offer.bankGuaranteePaise, format: 'money', best: 'max' },
  { section: 'Terms', label: 'Offer valid until', value: (c) => (c.offer.validUntil ? formatDate(c.offer.validUntil) : null), format: 'text' },
  { section: 'Terms', label: 'Amenities', value: (c) => c.offer.amenities, format: 'text' },
]

export function formatValue(v: Value, format: ComparisonRow['format']): string {
  if (v == null || v === '') return '—'
  if (typeof v === 'string') return v
  switch (format) {
    case 'money': return formatRupees(v / 100, Math.abs(v) >= 100000 ? 0 : 2) // whole rupees from ₹1,000 up
    case 'sqft': return `${formatNumber(v)} sq ft`
    case 'percent': return `${formatNumber(v, 1)}%`
    case 'months': return `${formatNumber(v, 0)} months`
    default: return formatNumber(v)
  }
}

/** Positions holding the best value of a row; none when the values are all the same or not ranked. */
export function bestOf(values: Value[], best: ComparisonRow['best']): Set<number> {
  if (!best) return new Set()
  const nums = values.map((v) => (typeof v === 'number' ? v : null))
  const known = nums.filter((v): v is number => v != null)
  if (known.length < 2 || known.every((v) => v === known[0])) return new Set()
  const target = best === 'max' ? Math.max(...known) : Math.min(...known)
  return new Set(nums.flatMap((v, i) => (v === target ? [i] : [])))
}

/** The rows of the table for these offers: each row's shown values and which of them are best. */
export function comparisonTable(comparison: Comparison, units: CompareUnit[], group: UnitGroup, marketRatePaise: number | null) {
  const test = UNIT_GROUPS.find((g) => g.value === group)?.test ?? (() => true)
  const ids = new Set(units.filter(test).map((u) => u.id))
  const ctxs: Ctx[] = comparison.map((c) => ({ offer: c.offer, summary: summarise(c.outcomes.filter((o) => ids.has(o.unitId))), hasMarketRate: !!marketRatePaise }))
  const rows = COMPARISON_ROWS.filter((r) => !r.needsMarketRate || marketRatePaise).map((row) => {
    const values = ctxs.map((c) => row.value(c))
    return { row, values, shown: values.map((v) => formatValue(v, row.format)), best: bestOf(values, row.best) }
  })
  return { rows, summaries: ctxs.map((c) => c.summary), unitCount: ids.size }
}

/**
 * Unit by unit: each unit's new area and benefit under every offer (the total with the extra area valued, else the
 * cash), and which offer is best for it.
 */
export function unitRows(comparison: Comparison, units: CompareUnit[], group: UnitGroup, marketRatePaise: number | null) {
  const test = UNIT_GROUPS.find((g) => g.value === group)?.test ?? (() => true)
  return units.filter(test).map((unit) => {
    const cells = comparison.map((c) => c.byUnit.get(unit.id)!)
    const value = (o: UnitOutcome) => (marketRatePaise ? o.totalPaise : o.cashPaise)
    const counted = cells.map((o) => (o.existingSqft > 0 ? value(o) : null))
    return { unit, existingSqft: cells.find((o) => o.existingSqft > 0)?.existingSqft ?? null, cells, best: bestOf(counted, 'max') }
  })
}

/** Units left out of an offer's figures, with why (no area recorded, nothing offered for the configuration). */
export function problems(comparison: Comparison, units: CompareUnit[]) {
  const label = new Map(units.map((u) => [u.id, u.label]))
  const seen = new Map<string, string>()
  for (const c of comparison) for (const o of c.outcomes) if (o.problem && !seen.has(o.unitId)) seen.set(o.unitId, `${label.get(o.unitId)}: ${o.problem}`)
  return [...seen.values()]
}
