import { notFound } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import MeetingDetail from '@/components/office/MeetingDetail'
import AttachedDocuments from '@/components/records/AttachedDocuments'
import { can } from '@/lib/authz'
import { isoDay } from '@/lib/billing/periods'
import { pageContext } from '@/lib/context'
import { attachedDocuments } from '@/lib/documents'
import { formatDate } from '@/lib/format'
import { meetingKind, meetingWarnings, quorumNeeded, quorumRule, quorumWaived } from '@/lib/office/meeting-rules'
import { membersEntitled } from '@/lib/office/meetings'
import { plain } from '@/lib/plain'

export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { db, role, society } = await pageContext()
  const [m, documents, next] = await Promise.all([
    db.meeting.findUnique({ where: { id }, include: { items: { orderBy: { sequence: 'asc' } } } }), attachedDocuments(db, 'meeting', id), db.meeting.findFirst({ where: { adjournedFromId: id }, select: { id: true, meetingDate: true } }),
  ])
  if (!m) notFound()
  const total = await membersEntitled(db, m)
  const adjourned = !!m.adjournedFromId
  const canEdit = can(role, 'office')
  return (
    <>
      <TopNav title={m.title} subtitle={society.name} />
      <div className="admin-content">
        <MeetingDetail key={m.updatedAt.toISOString()} canEdit={canEdit}
          meeting={{ id, kind: m.kind, kindLabel: meetingKind(m.kind).label, title: m.title, meetingDate: isoDay(m.meetingDate), startTime: m.startTime, venue: m.venue, noticeDate: m.noticeDate ? isoDay(m.noticeDate) : null, status: m.status, membersTotal: m.membersTotal, membersPresent: m.membersPresent, chairedBy: m.chairedBy, minutes: m.minutes, isPast: m.meetingDate <= new Date() }}
          total={total} quorum={quorumWaived({ kind: m.kind, adjourned }) ? null : quorumNeeded(m.kind, total)} quorumRule={quorumRule(m.kind)}
          warnings={meetingWarnings({ kind: m.kind, meetingDate: m.meetingDate, noticeDate: m.noticeDate, status: m.status, membersTotal: total, membersPresent: m.membersPresent, adjourned })}
          items={plain(m.items).map(({ id: itemId, title, details, resolution, proposedBy, secondedBy, votesFor, votesAgainst, result }) => ({ id: itemId, title, details, resolution, proposedBy, secondedBy, votesFor, votesAgainst, result }))}
          next={next ? { id: next.id, date: formatDate(next.meetingDate) } : null} previousId={m.adjournedFromId} />
        <AttachedDocuments on="meeting" id={id} title="Papers" kinds={['MEETING_NOTICE', 'ATTENDANCE', 'MEETING_MINUTES', 'OTHER']} empty="Upload the signed notice, attendance sheet and minutes" documents={plain(documents)} canEdit={canEdit} />
      </div>
    </>
  )
}
