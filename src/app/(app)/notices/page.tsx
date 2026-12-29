import TopNav from '@/components/layout/TopNav'
import NoticeList from '@/components/office/NoticeList'
import { can } from '@/lib/authz'
import { isoDay } from '@/lib/billing/periods'
import { pageContext } from '@/lib/context'

export default async function NoticesPage() {
  const { db, role, society } = await pageContext()
  const notices = await db.notice.findMany({ orderBy: { createdAt: 'desc' }, take: 300 })
  return (
    <>
      <TopNav title="Notices" subtitle={society.name} />
      <div className="admin-content">
        <NoticeList canEdit={can(role, 'office')} memberLogin={society.memberLoginOn} notices={notices.map((n) => ({ id: n.id, title: n.title, status: n.status, date: isoDay(n.publishedAt ?? n.createdAt), showUntil: n.showUntil && isoDay(n.showUntil) }))} />
      </div>
    </>
  )
}
