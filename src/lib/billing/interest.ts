import { z } from 'zod'
import { addDays, dayOf, utcDay } from './periods'

/**
 * Interest on late dues: which rate applies on which day. A society's rates are kept with the date each one starts
 * (InterestRate rows), so a new rate never changes what was charged before it, and from the day set on the society
 * the limit in the Maharashtra Rules of June 2026 applies whatever rate was entered. Client-safe.
 */

/** The most a society may charge a year: under the 2014 model bye-laws, and from `capFrom` under the 2026 Rules */
export const OLD_MAX_RATE = 21
export const MAX_RATE = 12
/** The date on the 2026 Rules: the limit cannot start before it */
export const RULES_DATED = utcDay(2026, 5, 18)

export interface InterestTerm { fromDate: Date | string; ratePercent: number; graceDays: number }
export interface InterestRules { terms: InterestTerm[]; capFrom: Date | string }

export const NO_INTEREST: InterestRules = { terms: [], capFrom: RULES_DATED }

/** The rate and grace days in force on a day; no interest before the first one starts. */
export function interestOn(rules: InterestRules, date: Date | string): { ratePercent: number; graceDays: number } {
  const day = dayOf(date).getTime()
  let current: InterestTerm | null = null
  for (const t of rules.terms) {
    const from = dayOf(t.fromDate).getTime()
    if (from <= day && (!current || from > dayOf(current.fromDate).getTime())) current = t
  }
  if (!current) return { ratePercent: 0, graceDays: 0 }
  const max = day >= dayOf(rules.capFrom).getTime() ? MAX_RATE : OLD_MAX_RATE
  return { ratePercent: Math.min(current.ratePercent, max), graceDays: current.graceDays }
}

/**
 * The rate over time, for adding up interest: from `after` (the end of the day before a rate starts) until the next
 * step. Interest from 15 April to 1 July is for the days 16 April to 1 July, so a rate starting on 1 July first counts
 * for the day that ends on 1 July.
 */
export function rateSteps(rules: InterestRules): { after: number; ratePercent: number }[] {
  const starts = [...rules.terms.map((t) => t.fromDate), rules.capFrom].map((d) => dayOf(d).getTime())
  return [...new Set(starts)].sort((a, b) => a - b)
    .map((start) => ({ after: addDays(new Date(start), -1).getTime(), ratePercent: interestOn(rules, new Date(start)).ratePercent }))
}

/** A rate as the form sends it. The limit for its date is checked with the society's own setting (lib/billing/rates.ts). */
export const InterestTermSchema = z.object({
  fromDate: z.coerce.date({ message: 'Enter the date the rate starts' }).min(utcDay(1960, 0), 'Enter a later date').transform(dayOf),
  ratePercent: z.coerce.number({ message: 'Enter the interest rate' }).min(0, 'The interest rate cannot be negative').max(OLD_MAX_RATE, `The interest rate cannot be more than ${OLD_MAX_RATE}% a year`),
  graceDays: z.coerce.number({ message: 'Enter the grace days' }).int('Enter whole days').min(0, 'The grace days cannot be negative').max(90, 'Allow at most 90 grace days'),
})
