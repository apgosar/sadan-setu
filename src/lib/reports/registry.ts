import { can, type Permission } from '@/lib/authz'
import type { SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { parseDate } from '@/lib/record-kinds'
import type { SocietyRow } from '@/lib/pdf/society-page'
import { dayOf, utcDay } from '@/lib/billing/periods'
import { ACCOUNT_REPORTS } from './accounts'
import { DUES_REPORTS } from './dues'
import { REDEV_REPORTS } from './redev'
import { REGISTER_REPORTS } from './registers'
import type { ReportTable } from './table'

/**
 * Every report the app has. Adding one here gives it a page under /reports, an Excel file and a PDF
 * (/api/reports/<key>?format=xlsx|pdf). `takes`: a period (from, to), one date (on), or nothing.
 */

export interface ReportContext { db: SocietyDb; society: SocietyRow; from: Date; to: Date; /** Only this account (the ledger) */ account?: string }
export interface ReportDef {
  key: string
  title: string
  about: string
  group: string
  takes: 'period' | 'date' | 'nothing'
  permission: Permission
  load: (ctx: ReportContext) => Promise<Omit<ReportTable, 'title' | 'period'> & { title?: string; period?: string }>
}

export const REPORTS: readonly ReportDef[] = [...DUES_REPORTS, ...ACCOUNT_REPORTS, ...REGISTER_REPORTS, ...REDEV_REPORTS]

export const reportDef = (key: string) => REPORTS.find((r) => r.key === key)
export const reportsFor = (role: unknown) => REPORTS.filter((r) => can(role, r.permission))

/** 1 April of the financial year a day falls in */
export const yearStart = (d: Date) => utcDay(d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1, 3)

export interface ReportQuery { from?: string | null; to?: string | null; account?: string | null }

/** The dates asked for; left out, this financial year so far (or today) */
export function reportDates(query: ReportQuery, now = new Date()): { from: Date; to: Date } {
  const to = (query.to && parseDate(query.to)) || dayOf(now)
  const from = (query.from && parseDate(query.from)) || yearStart(to)
  return from > to ? { from: to, to: from } : { from, to }
}

export async function loadReport(key: string, role: unknown, base: { db: SocietyDb; society: SocietyRow }, query: ReportQuery): Promise<{ def: ReportDef; from: Date; to: Date; table: ReportTable }> {
  const def = reportDef(key)
  if (!def) throw fail('notFound', 'Report not found')
  if (!can(role, def.permission)) throw fail('forbidden')
  const { from, to } = reportDates(query)
  const period = def.takes === 'period' ? `${formatDate(from)} to ${formatDate(to)}` : `As on ${formatDate(def.takes === 'date' ? to : new Date())}`
  return { def, from, to, table: { title: def.title, period, ...(await def.load({ ...base, from, to, account: query.account || undefined })) } }
}
