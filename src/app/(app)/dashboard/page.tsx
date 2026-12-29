import { Building2, CalendarClock, CalendarX, CircleAlert, FileBadge, Home, IndianRupee, MessageSquareWarning, ParkingSquare, Users, Wallet } from 'lucide-react'
import TopNav from '@/components/layout/TopNav'
import { ButtonLink, Card, EmptyState, PageHeader, StatCard } from '@/components/ui'
import { pageContext } from '@/lib/context'
import { can } from '@/lib/authz'
import { loadBuildings } from '@/lib/building-view'
import { openComplaints } from '@/lib/member/complaints'
import { deadlineSummary } from '@/lib/office/deadlines'
import { formatDate, formatPaise, formatRupeesCompact } from '@/lib/format'
import { utcDay } from '@/lib/billing/periods'
import { ROLE_LABELS } from '@/lib/roles'
import { unitFilter } from '@/lib/unit-filters'

export default async function DashboardPage() {
  const { db, role, society, user } = await pageContext()
  const now = new Date()
  const [buildings, slotCount, allottedCount, vehicleCount, collected, deadlines, complaints] = await Promise.all([
    loadBuildings(db, society.id),
    db.parkingSlot.count(),
    db.parkingAllotment.count({ where: { toDate: null } }),
    db.vehicle.count({ where: { isActive: true } }),
    db.payment.aggregate({ where: { status: 'RECORDED', paidOn: { gte: utcDay(now.getUTCFullYear(), now.getUTCMonth()) } }, _sum: { amountPaise: true }, _count: { _all: true } }),
    deadlineSummary(db),
    openComplaints(db),
  ])
  const units = buildings.flatMap((b) => b.units)
  // Each card counts with the same test as the list it opens, so the number on the card is the number of rows you get
  const count = (show: string) => units.filter(unitFilter(show).test).length
  const tenanted = count('TENANTED')
  const rentProblems = count('RENT_EXPIRED')
  const rentExpiring = count('RENT_EXPIRING')
  const noCertificate = count('NO_CERTIFICATE')
  const toCheck = count('TO_CHECK')
  const owing = count('DUES')
  const inUse = count('ALL')
  const dues = units.reduce((s, u) => s + Math.max(u.duesPaise, 0), 0)
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

  return (
    <>
      <TopNav title="Dashboard" subtitle={`${society.name} · ${user.name}, ${ROLE_LABELS[role]}`} />
      <div className="admin-content">
        <PageHeader actions={<ButtonLink href="/buildings" variant="primary"><Building2 /> Building View</ButtonLink>} />

        {units.length === 0 ? (
          <Card>
            <EmptyState title={<><Building2 /> Let&apos;s map your society</>}>
              <p className="mb-4">Add the buildings and units, then import owners, share certificates, tenants and parking from Excel.</p>
              {can(role, 'manage') && (
                <div className="flex gap-2 justify-center wrap">
                  <ButtonLink href="/setup" variant="primary">Set up buildings</ButtonLink>
                  <ButtonLink href="/import">Import from Excel</ButtonLink>
                </div>
              )}
            </EmptyState>
          </Card>
        ) : (
          <div className="grid grid-tiles gap-4">
            <StatCard href="/buildings" label="Units" value={inUse} icon={<Home />} note={plural(buildings.length, 'building')} />
            <StatCard href="/units?show=TENANTED" label="Tenanted" value={tenanted} icon={<Users />} note={`${inUse ? Math.round((tenanted / inUse) * 100) : 0}% of units`} />
            <StatCard href="/units?show=RENT_EXPIRED" label="Rent agreement expired or missing" value={rentProblems} icon={<CalendarX />}
              tone={rentProblems > 0 ? 'warning' : undefined} note={rentExpiring > 0 ? `${rentExpiring} more ${rentExpiring === 1 ? 'expires' : 'expire'} in 30 days` : 'none expiring in 30 days'} />
            <StatCard href={noCertificate > 0 ? '/units?show=NO_CERTIFICATE' : '/units'} label="Share certificates" value={`${inUse - noCertificate}/${inUse}`} icon={<FileBadge />}
              tone={noCertificate > 0 ? 'warning' : undefined} note={noCertificate > 0 ? `${noCertificate} not recorded` : 'all recorded'} />
            <StatCard href="/units?show=TO_CHECK" label="Units to check" value={toCheck} icon={<CircleAlert />}
              tone={toCheck > 0 ? 'warning' : undefined} note={toCheck > 0 ? 'records incomplete' : 'all records complete'} />
            <StatCard href="/deadlines" label="Deadlines" value={deadlines.overdue + deadlines.soon} icon={<CalendarClock />} tone={deadlines.overdue > 0 ? 'warning' : undefined}
              note={deadlines.overdue > 0 ? `${deadlines.overdue} overdue` : deadlines.next ? `next: ${deadlines.next.title}, ${formatDate(deadlines.next.dueDate)}` : 'none on the list'} />
            <StatCard href="/complaints" label="Open complaints" value={complaints} icon={<MessageSquareWarning />} tone={complaints > 0 ? 'warning' : undefined} note={complaints > 0 ? 'waiting for the society' : 'nothing waiting'} />
            <StatCard href="/parking" label="Parking" value={`${allottedCount}/${slotCount}`} icon={<ParkingSquare />} note={`slots allotted · ${plural(vehicleCount, 'vehicle')}`} />
            <StatCard href="/dues" label="Dues outstanding" value={formatRupeesCompact(dues / 100)} exact={formatPaise(dues)} icon={<IndianRupee />} note={owing === 1 ? '1 unit owes' : `${owing} units owe`} />
            <StatCard href="/payments" label="Collected this month" value={formatRupeesCompact((collected._sum.amountPaise ?? 0) / 100)} exact={formatPaise(collected._sum.amountPaise ?? 0)} icon={<Wallet />} note={plural(collected._count._all, 'payment')} />
          </div>
        )}
      </div>
    </>
  )
}
