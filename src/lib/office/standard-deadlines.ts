import { utcDay } from '@/lib/billing/periods'

/**
 * What most Maharashtra housing societies have to do, to start the deadline list from. Dates follow the co-operative
 * year (1 April to 31 March). They are a starting point: the society's auditor or lawyer confirms them, and every one
 * can be changed after it is added. `on` is the usual day of the year; without it the society gives its own date (when
 * the lift was last inspected, when the policy ends). Pure and client-safe.
 */
export interface StandardDeadline {
  key: string
  title: string
  basis: string
  repeatMonths: number
  /** Day and month (1 = January) it falls on each year */
  on?: { day: number; month: number }
  /** What the date asked for is */
  ask?: string
  remindDays?: number
}

export const STANDARD_DEADLINES: readonly StandardDeadline[] = [
  { key: 'accounts', title: 'Finalise the year\'s accounts', basis: 'Bye-laws: within 45 days of the year end', repeatMonths: 12, on: { day: 15, month: 5 } },
  { key: 'audit', title: 'Statutory audit completed', basis: 'Section 81: within four months of the year end', repeatMonths: 12, on: { day: 31, month: 7 }, remindDays: 60 },
  { key: 'agm', title: 'Hold the annual general meeting', basis: 'Section 75: within six months of the year end. Send the notice 14 clear days before', repeatMonths: 12, on: { day: 30, month: 9 }, remindDays: 60 },
  { key: 'returns', title: 'File the annual returns with the Registrar', basis: 'Section 79: within six months of the year end', repeatMonths: 12, on: { day: 30, month: 9 } },
  { key: 'rectification', title: 'Send the audit rectification report', basis: 'Section 82: within three months of the audit report. Change the date to match your report', repeatMonths: 12, on: { day: 31, month: 10 } },
  { key: 'income-tax', title: 'File the society\'s income tax return', basis: 'Ask your tax consultant which date applies to the society', repeatMonths: 12, on: { day: 31, month: 7 } },
  { key: 'fire-jan', title: 'Fire safety Form B (January)', basis: 'Fire Prevention Act: certificate from a licensed agency every January', repeatMonths: 12, on: { day: 31, month: 1 } },
  { key: 'fire-jul', title: 'Fire safety Form B (July)', basis: 'Fire Prevention Act: certificate from a licensed agency every July', repeatMonths: 12, on: { day: 31, month: 7 } },
  { key: 'lift', title: 'Lift inspection', basis: 'Yearly inspection of each lift', repeatMonths: 12, ask: 'Next inspection due' },
  { key: 'insurance', title: 'Renew the building insurance', basis: 'The day the policy ends', repeatMonths: 12, ask: 'Policy ends on' },
  { key: 'tanks', title: 'Clean the water tanks', basis: 'Every six months is usual', repeatMonths: 6, ask: 'Next cleaning' },
  { key: 'structural', title: 'Structural audit', basis: 'Bye-laws: every 5 years for a building 15 to 30 years old, every 3 years after 30. Set the repeat to match', repeatMonths: 60, ask: 'Next audit due', remindDays: 90 },
  { key: 'election', title: 'Elect the managing committee', basis: 'The committee\'s term is five years. Tell the election authority six months before', repeatMonths: 60, ask: 'Present term ends on', remindDays: 180 },
]

/** The next time a yearly date comes, today included */
export function nextOn(on: { day: number; month: number }, today: Date): Date {
  const y = today.getUTCFullYear()
  const thisYear = utcDay(y, on.month - 1, on.day)
  return thisYear >= utcDay(y, today.getUTCMonth(), today.getUTCDate()) ? thisYear : utcDay(y + 1, on.month - 1, on.day)
}

/** The same day some months later; the last day of a month stays the last day (31 Jan + 6 months = 31 Jul, 30 Sep + 5 = 28 Feb) */
export function addMonths(date: Date, months: number): Date {
  const y = date.getUTCFullYear(), m = date.getUTCMonth() + months
  const last = utcDay(y, m + 1, 0).getUTCDate()
  const isLast = date.getUTCDate() === utcDay(y, date.getUTCMonth() + 1, 0).getUTCDate()
  return utcDay(y, m, isLast ? last : Math.min(date.getUTCDate(), last))
}

export function deadlineStatus(d: { dueDate: Date | string; remindDays: number; doneOn?: Date | string | null }, today = new Date()): 'DONE' | 'OVERDUE' | 'SOON' | 'LATER' {
  if (d.doneOn) return 'DONE'
  const days = (new Date(d.dueDate).getTime() - utcDay(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()).getTime()) / 86_400_000
  return days < 0 ? 'OVERDUE' : days <= d.remindDays ? 'SOON' : 'LATER'
}
