import { billingSettings, unitAccount } from '@/lib/billing/accounts'
import { isoDay } from '@/lib/billing/periods'
import type { SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { formatDate, formatPaise } from '@/lib/format'
import { reportPdf } from './pdf'
import type { ReportTable } from './table'

/** One unit's account from the start, with the running balance. */
export async function statementTable(db: SocietyDb, societyId: string, unitId: string): Promise<{ unitNumber: string; table: ReportTable }> {
  const [unit, settings] = await Promise.all([
    db.unit.findUnique({ where: { id: unitId }, select: { unitNumber: true, building: { select: { name: true } }, owners: { where: { toDate: null }, orderBy: { holderOrder: 'asc' }, select: { name: true } } } }),
    billingSettings(db, societyId),
  ])
  if (!unit) throw fail('notFound', 'Unit not found')
  const account = await unitAccount(db, settings, unitId)
  return {
    unitNumber: unit.unitNumber,
    table: {
      title: 'Statement of account',
      period: [`Unit ${unit.unitNumber}, ${unit.building.name}`, unit.owners.map((o) => o.name).join(', '), `as on ${formatDate(new Date())}`].filter(Boolean).join(' · '),
      columns: [
        { key: 'date', label: 'Date', format: 'date' }, { key: 'ref', label: 'Particulars' }, { key: 'billed', label: 'Billed', format: 'money', total: true }, { key: 'paid', label: 'Paid', format: 'money', total: true }, { key: 'balance', label: 'Balance', format: 'money' },
      ],
      rows: account.entries.map((x) => ({ cells: { date: isoDay(x.date), ref: x.ref, billed: x.debitPaise || null, paid: x.creditPaise || null, balance: x.balancePaise } })),
      notes: [
        account.balancePaise > 0 ? `Outstanding: ${formatPaise(account.balancePaise)}, of which ${formatPaise(account.overduePaise)} is past its due date.` : 'Nothing is outstanding.',
        ...(account.unbilledInterestPaise ? [`Interest of ${formatPaise(account.unbilledInterestPaise)} up to today is not billed yet and is not in the balance.`] : []),
        'A minus balance is money paid in advance.',
      ],
      empty: 'No bills or payments yet',
    },
  }
}

export async function statementPdf(db: SocietyDb, societyId: string, unitId: string) {
  const [{ unitNumber, table }, society] = await Promise.all([statementTable(db, societyId, unitId), db.society.findUniqueOrThrow({ where: { id: societyId } })])
  return { unitNumber, pdf: await reportPdf(society, table) }
}
