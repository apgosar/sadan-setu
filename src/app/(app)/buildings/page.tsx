import TopNav from '@/components/layout/TopNav'
import BuildingViewer from '@/components/building/BuildingViewer'
import { Card } from '@/components/ui'
import { pageContext } from '@/lib/context'
import { can } from '@/lib/authz'
import { loadBuildings } from '@/lib/building-view'
import { plain } from '@/lib/plain'

export default async function BuildingsPage() {
  const { db, role, society } = await pageContext()
  const buildings = (await loadBuildings(db, society.id)).map((b) => ({ ...b, units: b.units.filter((u) => u.isActive) }))
  const units = buildings.reduce((n, b) => n + b.units.length, 0)
  return (
    <>
      <TopNav title="Building View" subtitle={`${society.name} · ${buildings.length} building${buildings.length === 1 ? '' : 's'}, ${units} units`} />
      <div className="admin-content">
        <Card className="p-5">
          <BuildingViewer buildings={plain(buildings)} canSetup={can(role, 'manage')} />
        </Card>
      </div>
    </>
  )
}
