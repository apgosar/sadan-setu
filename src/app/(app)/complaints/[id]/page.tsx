import Link from 'next/link'
import { notFound } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import ComplaintThread from '@/components/member/ComplaintThread'
import ReplyButton from '@/components/office/ReplyButton'
import AttachedDocuments from '@/components/records/AttachedDocuments'
import { Card, StatusBadge } from '@/components/ui'
import { can } from '@/lib/authz'
import { pageContext } from '@/lib/context'
import { attachedDocuments } from '@/lib/documents'
import { formatDate } from '@/lib/format'
import { plain } from '@/lib/plain'
import { complaintKindLabel } from '@/lib/status'

export default async function ComplaintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { db, role } = await pageContext()
  const [c, documents] = await Promise.all([db.complaint.findUnique({ where: { id }, include: { unit: { select: { unitNumber: true } }, updates: { orderBy: { createdAt: 'asc' } } } }), attachedDocuments(db, 'complaint', id)])
  if (!c) notFound()
  const canEdit = can(role, 'office')
  return (
    <>
      <TopNav title={c.number} subtitle={`${complaintKindLabel(c.category)} · ${c.unit.unitNumber}`} />
      <div className="admin-content">
        <Card className="p-5 mb-4">
          <div className="flex justify-between gap-3 wrap"><h2 className="card-title">{c.subject}</h2><StatusBadge kind="complaint" status={c.status} /></div>
          <p className="text-xs text-muted">Raised {formatDate(c.createdAt)} by {c.raisedBy} · <Link href={`/units/${c.unitId}`}>Unit {c.unit.unitNumber}</Link></p>
          {c.details && <p className="pre-wrap mt-3">{c.details}</p>}
          {canEdit && <div className="mt-4"><ReplyButton id={id} status={c.status} /></div>}
        </Card>
        <ComplaintThread updates={c.updates} />
        <AttachedDocuments on="complaint" id={id} title="Photos and papers" kinds={['PHOTO', 'OTHER']} empty="Upload a photo or a paper. The member sees it too" documents={plain(documents)} canEdit={canEdit} />
      </div>
    </>
  )
}
