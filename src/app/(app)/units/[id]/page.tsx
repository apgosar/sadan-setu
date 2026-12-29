import { notFound } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import { pageContext } from '@/lib/context'
import { can } from '@/lib/authz'
import { plain } from '@/lib/plain'
import { categoryLabel } from '@/lib/status'
import { floorLabel } from '@/lib/structure'
import { unitHealth } from '@/lib/unit-health'
import { KEPT_RECORDS } from '@/lib/units'
import { billingSettings, unitAccount } from '@/lib/billing/accounts'
import { qrPath } from '@/lib/billing/qr'
import { upiLink, upiNote } from '@/lib/billing/upi'
import UnitRecord from './UnitRecord'

export default async function UnitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { db, role, society } = await pageContext()
  const unit = await db.unit.findUnique({
    where: { id },
    include: {
      building: { select: { id: true, name: true } },
      owners: { orderBy: [{ toDate: { sort: 'desc', nulls: 'first' } }, { holderOrder: 'asc' }] },
      certificates: { orderBy: { createdAt: 'desc' }, include: { transfers: { orderBy: { transferDate: 'desc' } } } },
      nominations: { orderBy: { createdAt: 'asc' } },
      chainAgreements: { orderBy: { sequence: 'asc' } },
      rentAgreements: { orderBy: { endDate: 'desc' } },
      allotments: { orderBy: { createdAt: 'asc' } },
      vehicles: { orderBy: { createdAt: 'asc' } },
      documents: { orderBy: { createdAt: 'desc' } },
    },
  })
  if (!unit) notFound()
  const [buildings, slots, account, keptRecords] = await Promise.all([
    db.building.findMany({ orderBy: [{ sequence: 'asc' }, { name: 'asc' }], select: { id: true, name: true } }),
    db.parkingSlot.findMany({ orderBy: { code: 'asc' }, select: { id: true, code: true, location: true } }),
    billingSettings(db, society.id).then((s) => unitAccount(db, s, id)),
    db.unit.count({ where: { id, ...KEPT_RECORDS } }),
  ])
  const health = unitHealth({ ...unit, account })
  const upi = upiLink({ upiId: society.upiId, name: society.bankAccountName || society.name, amountPaise: account.balancePaise, note: upiNote(unit.unitNumber) })
  const ledger = {
    upi: upi ? { link: upi, ...qrPath(upi) } : null,
    balancePaise: account.balancePaise, overduePaise: account.overduePaise, daysOverdue: account.daysOverdue,
    unbilledInterestPaise: account.unbilledInterestPaise,
    entries: account.entries.map((e) => ({ ...e, date: e.date.toISOString() })).reverse(),
  }

  return (
    <>
      <TopNav title={`Unit ${unit.unitNumber}`} subtitle={`${unit.building.name} · ${floorLabel(unit.floorNumber)} · ${[categoryLabel(unit.category), unit.configuration].filter(Boolean).join(' ')}`} />
      <div className="admin-content">
        <UnitRecord
          unit={plain(unit)}
          health={health}
          ledger={ledger}
          canBill={can(role, 'billing')}
          buildings={buildings}
          slots={slots}
          canEdit={can(role, 'records')}
          canTransfer={can(role, 'transfers')}
          canManage={can(role, 'manage')}
          hasKeptRecords={keptRecords > 0}
        />
      </div>
    </>
  )
}
