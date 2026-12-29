import TopNav from '@/components/layout/TopNav'
import { pageContext } from '@/lib/context'
import { plain } from '@/lib/plain'
import OfficeBearers from './OfficeBearers'

export default async function OfficeBearersPage() {
  const { db, society, user } = await pageContext('manage')
  const memberships = await db.societyMembership.findMany({
    where: { role: { not: 'MEMBER' } },
    include: { user: { select: { name: true, mobile: true, email: true } } },
    orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
  })
  const rows = memberships.map((m) => ({ id: m.id, userId: m.userId, name: m.user.name, mobile: m.user.mobile, email: m.user.email, role: m.role, designation: m.designation, isActive: m.isActive }))
  return (
    <>
      <TopNav title="Office Bearers" subtitle={`${society.name} · who can sign in`} />
      <div className="admin-content">
        <OfficeBearers rows={plain(rows)} myId={user.id} />
      </div>
    </>
  )
}
