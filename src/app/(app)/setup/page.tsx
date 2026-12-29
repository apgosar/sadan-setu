import TopNav from '@/components/layout/TopNav'
import { pageContext } from '@/lib/context'
import { plain } from '@/lib/plain'
import MemberLogin from '@/components/setup/MemberLogin'
import SocietyDetailsForm from '@/components/setup/SocietyDetailsForm'
import BuildingsSetup from '@/components/setup/BuildingsSetup'

export default async function SetupPage() {
  const { db, society } = await pageContext('manage')
  const buildings = await db.building.findMany({
    orderBy: [{ sequence: 'asc' }, { name: 'asc' }],
    include: { _count: { select: { units: true } } },
  })
  const [units, withMobile, signedIn] = await Promise.all([
    db.unit.count({ where: { isActive: true } }), db.unit.count({ where: { isActive: true, owners: { some: { toDate: null, mobile: { not: null } } } } }), db.societyMembership.count({ where: { role: 'MEMBER', isActive: true } }),
  ])
  return (
    <>
      <TopNav title="Society Setup" subtitle={society.name} />
      <div className="admin-content">
        <BuildingsSetup buildings={plain(buildings.map((b) => ({ id: b.id, name: b.name, totalFloors: b.totalFloors, unitCount: b._count.units })))} />
        <MemberLogin on={society.memberLoginOn} units={units} withMobile={withMobile} signedIn={signedIn} />
        <SocietyDetailsForm society={plain(society)} />
      </div>
    </>
  )
}
