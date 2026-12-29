import TopNav from '@/components/layout/TopNav'
import { pageContext } from '@/lib/context'
import { loadBuildings } from '@/lib/building-view'
import { plain } from '@/lib/plain'
import UnitsList from './UnitsList'

export default async function UnitsPage() {
  const { db, society } = await pageContext()
  const buildings = await loadBuildings(db, society.id)
  const rows = buildings.flatMap((b) => b.units.map((u) => ({ ...u, buildingName: b.name })))
  return (
    <>
      <TopNav title="All Units" subtitle={`${society.name} · ${rows.filter((u) => u.isActive).length} units`} />
      <div className="admin-content">
        <UnitsList rows={plain(rows)} />
      </div>
    </>
  )
}
