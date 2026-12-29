import { redirect } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import { sessionUser } from '@/lib/context'
import { prisma } from '@/lib/db'
import { plain } from '@/lib/plain'
import Societies from './Societies'

/** Platform admin: every society on the platform, and adding a new one. */
export default async function PlatformPage() {
  const user = await sessionUser()
  if (!user.platform) redirect('/dashboard')
  const societies = await prisma.society.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { units: true, memberships: { where: { role: { not: 'MEMBER' } } } } } },
  })
  const rows = societies.map((s) => ({ id: s.id, name: s.name, city: s.city, code: s.code, units: s._count.units, bearers: s._count.memberships, isActive: s.isActive }))
  return (
    <>
      <TopNav title="All Societies" subtitle={`${rows.length} on the platform`} />
      <div className="admin-content">
        <Societies rows={plain(rows)} currentId={user.societyId} />
      </div>
    </>
  )
}
