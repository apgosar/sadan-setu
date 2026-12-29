import { notFound } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import NoticeActions from '@/components/office/NoticeActions'
import AttachedDocuments from '@/components/records/AttachedDocuments'
import { Card, StatusBadge } from '@/components/ui'
import { can } from '@/lib/authz'
import { isoDay } from '@/lib/billing/periods'
import { pageContext } from '@/lib/context'
import { attachedDocuments } from '@/lib/documents'
import { formatDate } from '@/lib/format'
import { plain } from '@/lib/plain'

export default async function NoticePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { db, role, society } = await pageContext()
  const [notice, documents, sent] = await Promise.all([
    db.notice.findUnique({ where: { id } }), attachedDocuments(db, 'notice', id), db.noticeDelivery.findMany({ where: { noticeId: id }, include: { unit: { select: { unitNumber: true } } } }),
  ])
  if (!notice) notFound()
  const units = (...status: string[]) => sent.filter((d) => status.includes(d.status))
  const list = (rows: typeof sent) => rows.map((d) => d.unit.unitNumber).sort().join(', ')
  return (
    <>
      <TopNav title={notice.title} subtitle={`Notice · ${society.name}`} />
      <div className="admin-content">
        <Card className="p-5 mb-4">
          <div className="flex justify-between gap-3 wrap mb-3">
            <div><StatusBadge kind="notice" status={notice.status} /> <span className="text-sm text-muted">{notice.publishedAt ? formatDate(notice.publishedAt) : 'Not published yet'}{notice.showUntil && ` · shown until ${formatDate(notice.showUntil)}`}</span></div>
            {can(role, 'office') && <NoticeActions notice={{ id, title: notice.title, body: notice.body, status: notice.status, showUntil: notice.showUntil ? isoDay(notice.showUntil) : '' }} memberLogin={society.memberLoginOn} />}
          </div>
          <p className="pre-wrap">{notice.body}</p>
        </Card>
        {sent.length > 0 && (
          <Card className="p-5 mb-4">
            <h3 className="card-title mb-2">On WhatsApp</h3>
            <p>Sent to {units('SENT').length}{units('SIMULATED').length > 0 && `, test mode ${units('SIMULATED').length}`}{units('QUEUED').length > 0 && `, waiting ${units('QUEUED').length}`}</p>
            {units('FAILED').length > 0 && <p className="text-muted">Could not be sent: {list(units('FAILED'))}</p>}
            {units('NO_MOBILE').length > 0 && <p className="text-muted">No mobile number on record: {list(units('NO_MOBILE'))}</p>}
          </Card>
        )}
        <AttachedDocuments on="notice" id={id} title="Papers" kinds={['NOTICE_PAPER', 'OTHER']} empty="Upload a circular or a photo to show with the notice" documents={plain(documents)} canEdit={can(role, 'office') && notice.status !== 'WITHDRAWN'} />
      </div>
    </>
  )
}
