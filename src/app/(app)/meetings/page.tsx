import TopNav from '@/components/layout/TopNav'
import MeetingList from '@/components/office/MeetingList'
import { can } from '@/lib/authz'
import { isoDay } from '@/lib/billing/periods'
import { pageContext } from '@/lib/context'

export default async function MeetingsPage() {
  const { db, role, society } = await pageContext()
  const meetings = await db.meeting.findMany({ orderBy: [{ meetingDate: 'desc' }, { startTime: 'desc' }], include: { _count: { select: { items: true } } } })
  return (
    <>
      <TopNav title="Meetings" subtitle={society.name} />
      <div className="admin-content">
        <MeetingList meetings={meetings.map((m) => ({ id: m.id, title: m.title, date: isoDay(m.meetingDate), startTime: m.startTime, venue: m.venue, status: m.status, items: m._count.items }))} canEdit={can(role, 'office')} />
      </div>
    </>
  )
}
