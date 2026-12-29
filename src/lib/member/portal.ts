import { billingSettings, unitAccounts } from '@/lib/billing/accounts'
import { isoDay } from '@/lib/billing/periods'
import { qrPath } from '@/lib/billing/qr'
import { upiLink, upiNote } from '@/lib/billing/upi'
import type { SocietyDb } from '@/lib/db'
import { memberUnits, shownNow } from './access'

/** What a member's own pages show: each of their units with its account, bills, payments and what is on record. */

interface SocietyPay { id: string; name: string; upiId: string | null; bankAccountName: string | null }

export async function myUnits(db: SocietyDb, society: SocietyPay, mobile: string) {
  const mine = await memberUnits(db, mobile)
  if (mine.length === 0) return []
  const ids = mine.map((m) => m.id)
  const [accounts, units] = await Promise.all([
    billingSettings(db, society.id).then((s) => unitAccounts(db, s, { unitIds: ids })),
    db.unit.findMany({
      where: { id: { in: ids } }, orderBy: { unitNumber: 'asc' },
      select: {
        id: true, unitNumber: true, building: { select: { name: true } },
        owners: { where: { toDate: null }, orderBy: { holderOrder: 'asc' }, select: { name: true } },
        certificates: { where: { status: 'CURRENT' }, select: { certificateNo: true, sharesCount: true } },
        nominations: { orderBy: { createdAt: 'asc' }, select: { nomineeName: true, relationship: true, nominatedOn: true, createdAt: true } },
        allotments: { where: { toDate: null }, select: { slot: { select: { code: true } } } },
        bills: { where: { status: 'ISSUED' }, orderBy: { billDate: 'desc' }, take: 36, select: { id: true, number: true, billDate: true, dueDate: true, run: { select: { label: true } }, totalDuePaise: true } },
        payments: { orderBy: { paidOn: 'desc' }, take: 36, select: { id: true, paidOn: true, amountPaise: true, mode: true, receiptNo: true, status: true } },
      },
    }),
  ])
  return units.map((u) => {
    const since = mine.find((m) => m.id === u.id)!.since // nothing from before this person owned the unit
    const own = (d: Date) => !since || d >= since
    const account = accounts.get(u.id)
    const balancePaise = account?.balancePaise ?? 0
    const link = upiLink({ upiId: society.upiId, name: society.bankAccountName || society.name, amountPaise: balancePaise, note: upiNote(u.unitNumber) })
    return {
      id: u.id, unitNumber: u.unitNumber, building: u.building.name, balancePaise, overduePaise: Math.min(account?.overduePaise ?? 0, Math.max(balancePaise, 0)),
      upi: link ? { link, ...qrPath(link) } : null,
      bills: u.bills.filter((b) => own(b.billDate)).map((b) => ({ id: b.id, number: b.number, period: b.run.label, dueDate: isoDay(b.dueDate), totalPaise: b.totalDuePaise })),
      payments: u.payments.filter((p) => own(p.paidOn)).map((p) => ({ id: p.id, paidOn: isoDay(p.paidOn), amountPaise: p.amountPaise, mode: p.mode, receiptNo: p.receiptNo, status: p.status })),
      owners: u.owners.map((o) => o.name),
      certificates: u.certificates.map((c) => ({ number: c.certificateNo, shares: c.sharesCount })),
      nominees: u.nominations.filter((n) => own(n.nominatedOn ?? n.createdAt)).map((n) => [n.nomineeName, n.relationship && `(${n.relationship})`].filter(Boolean).join(' ')),
      parking: u.allotments.map((a) => a.slot.code),
    }
  })
}
export type MyUnit = Awaited<ReturnType<typeof myUnits>>[number]

export const shownNotices = (db: SocietyDb, take = 100) => db.notice.findMany({ where: shownNow(), orderBy: { publishedAt: 'desc' }, take })

/** The complaints of the person's units, from the day they owned them */
export async function myComplaints(db: SocietyDb, mobile: string) {
  const mine = await memberUnits(db, mobile)
  const rows = await db.complaint.findMany({ where: { unitId: { in: mine.map((m) => m.id) } }, orderBy: { createdAt: 'desc' }, include: { unit: { select: { unitNumber: true } } } })
  return rows.filter((c) => { const since = mine.find((m) => m.id === c.unitId)?.since; return !since || c.createdAt >= since })
}
