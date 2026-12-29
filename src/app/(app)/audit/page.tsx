import TopNav from '@/components/layout/TopNav'
import AuditPoints from '@/components/accounts/AuditPoints'
import { yearStart } from '@/lib/accounts/books'
import { can } from '@/lib/authz'
import { financialYear, isoDay, utcDay } from '@/lib/billing/periods'
import { pageContext } from '@/lib/context'
import { peopleNames } from '@/lib/office-bearers'
import { plain } from '@/lib/plain'

export default async function AuditPage() {
  const { db, role, society } = await pageContext()
  const points = await db.auditPoint.findMany({ orderBy: [{ status: 'desc' }, { createdAt: 'desc' }] })
  const [documents, names] = await Promise.all([
    db.document.findMany({ where: { entityType: 'auditPoint', entityId: { in: points.map((p) => p.id) } }, orderBy: { createdAt: 'desc' } }),
    peopleNames(points.flatMap((p) => [p.raisedById, p.repliedById])),
  ])
  const year = yearStart(new Date()).getUTCFullYear()
  return (
    <>
      <TopNav title="Audit" subtitle={society.name} />
      <div className="admin-content">
        <AuditPoints canRaise={can(role, 'audit')} canReply={can(role, 'accounts')} years={[1, 0, 2, 3].map((n) => financialYear(utcDay(year - n, 3)))}
          points={points.map((p) => ({
            id: p.id, year: p.year, title: p.title, details: p.details, status: p.status, reply: p.reply, raisedBy: names(p.raisedById), raisedOn: isoDay(p.createdAt),
            repliedBy: p.repliedById && names(p.repliedById), repliedOn: p.repliedAt && isoDay(p.repliedAt), documents: plain(documents.filter((d) => d.entityId === p.id)),
          }))} />
      </div>
    </>
  )
}
