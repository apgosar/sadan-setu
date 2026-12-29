import TopNav from '@/components/layout/TopNav'
import { pageContext } from '@/lib/context'
import { describeEntry, historyGroup } from '@/lib/history'
import HistoryList from './HistoryList'

const PER_PAGE = 50

/** Who changed what in the society, newest first: the audit log in plain words. */
export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ show?: string; page?: string }> }) {
  const { db, society } = await pageContext('history')
  const params = await searchParams
  const group = historyGroup(params.show)
  const where = group.types.length ? { entityType: { in: [...group.types] } } : {}
  const total = await db.auditLog.count({ where })
  const pages = Math.max(1, Math.ceil(total / PER_PAGE))
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(params.page)) || 1))
  const entries = await db.auditLog.findMany({
    where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * PER_PAGE, take: PER_PAGE,
    include: { user: { select: { name: true } } },
  })

  // Entries hold ids; look up the units, bills and payments they are about
  const idsOf = (type: string) => entries.filter((e) => e.entityType === type).map((e) => e.entityId)
  const unitOf = (e: (typeof entries)[number]) => [e.newValues, e.oldValues].map((v) => (v as { unitId?: unknown } | null)?.unitId).find((v): v is string => typeof v === 'string')
  const [units, bills, payments] = await Promise.all([
    db.unit.findMany({ where: { id: { in: entries.map(unitOf).filter((id): id is string => !!id) } }, select: { id: true, unitNumber: true } }),
    db.bill.findMany({ where: { id: { in: idsOf('bill') } }, select: { id: true, number: true, unit: { select: { unitNumber: true } } } }),
    db.payment.findMany({ where: { id: { in: idsOf('payment') } }, select: { id: true, receiptNo: true, unit: { select: { unitNumber: true } } } }),
  ])
  const about = new Map<string, string[]>([
    ...units.map((u): [string, string[]] => [u.id, [u.unitNumber]]),
    ...bills.map((b): [string, string[]] => [b.id, [b.unit.unitNumber, b.number ?? 'draft']]),
    ...payments.map((p): [string, string[]] => [p.id, [p.unit.unitNumber, p.receiptNo ?? '']]),
  ])
  const rows = entries.map((e) => ({
    id: e.id, at: e.createdAt.toISOString(), by: e.user?.name ?? 'The app',
    ...describeEntry(e, about.get(unitOf(e) ?? '') ?? (['bill', 'payment'].includes(e.entityType) ? about.get(e.entityId) : undefined)),
  }))

  return (
    <>
      <TopNav title="Change History" subtitle={`${society.name} · who changed what`} />
      <div className="admin-content">
        <HistoryList rows={rows} show={group.value} page={page} pages={pages} />
      </div>
    </>
  )
}
