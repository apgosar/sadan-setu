/**
 * Billing periods. A society bills monthly, quarterly or half-yearly; quarters and halves follow the financial year
 * (April to March), as society accounts do. All dates are UTC midnight, so a date never shifts by a day across time
 * zones. Client-safe.
 */

export const BILLING_CYCLES = [
  { value: 'MONTHLY', label: 'Monthly', months: 1 },
  { value: 'QUARTERLY', label: 'Quarterly (Apr–Jun, Jul–Sep …)', months: 3 },
  { value: 'HALF_YEARLY', label: 'Half-yearly (Apr–Sep, Oct–Mar)', months: 6 },
] as const
export type BillingCycle = (typeof BILLING_CYCLES)[number]['value']

export const cycleMonths = (cycle: string): number => BILLING_CYCLES.find((c) => c.value === cycle)?.months ?? 1

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export const utcDay = (y: number, m: number, d = 1) => new Date(Date.UTC(y, m, d))
/** The same calendar day at UTC midnight */
export const dayOf = (date: Date | string) => {
  const d = new Date(date)
  return utcDay(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}
export const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000)
export const daysBetween = (from: Date, to: Date) => Math.round((dayOf(to).getTime() - dayOf(from).getTime()) / 86_400_000)

export interface Period { start: Date; end: Date; label: string }

/** The period of a cycle that contains a date. `end` is the last day of the period. */
export function periodFor(cycle: string, date: Date): Period {
  const months = cycleMonths(cycle)
  const d = dayOf(date)
  // Months counted from April, so quarters and halves line up with the financial year
  const fromApril = (d.getUTCMonth() - 3 + 12) % 12
  const startMonth = d.getUTCMonth() - (fromApril % months)
  const start = utcDay(d.getUTCFullYear(), startMonth)
  const end = addDays(utcDay(start.getUTCFullYear(), start.getUTCMonth() + months), -1)
  return { start, end, label: periodLabel(start, end) }
}

/** The period after one: what the next bill run is for. */
export const nextPeriod = (cycle: string, previous: { end: Date }) => periodFor(cycle, addDays(previous.end, 1))

export function periodLabel(start: Date, end: Date): string {
  const sy = start.getUTCFullYear(), ey = end.getUTCFullYear()
  if (start.getUTCMonth() === end.getUTCMonth() && sy === ey) return `${MONTHS_LONG[start.getUTCMonth()]} ${sy}`
  if (sy === ey) return `${MONTHS[start.getUTCMonth()]}–${MONTHS[end.getUTCMonth()]} ${sy}`
  return `${MONTHS[start.getUTCMonth()]} ${sy}–${MONTHS[end.getUTCMonth()]} ${ey}`
}

/** The financial year of a date as used in bill numbers: 2026-05-10 → "26-27" */
export function financialYear(date: Date): string {
  const d = dayOf(date)
  const y = d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1
  return `${String(y % 100).padStart(2, '0')}-${String((y + 1) % 100).padStart(2, '0')}`
}

/** yyyy-mm-dd, for date inputs */
export const isoDay = (date: Date | string) => dayOf(date).toISOString().slice(0, 10)
