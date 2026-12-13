import TopNav from '@/components/layout/TopNav'
import { pageContext } from '@/lib/context'
import { loadBuildings } from '@/lib/building-view'
import { plain } from '@/lib/plain'
import UnitsList from './UnitsList'

export default async function UnitsPage({ searchParams }: { searchParams: Promise<{ show?: string; q?: string }> }) {
  const { db, society } = await pageContext()
  const [buildings, sp] = await Promise.all([loadBuildings(db, society.id), searchParams])
  const rows = buildings.flatMap((b) => b.units.map((u) => ({ ...u, buildingName: b.name })))
  return (
    <>
      <TopNav title="All Units" subtitle={`${society.name} · ${rows.length} units`} />
      <div className="admin-content">
        <UnitsList rows={plain(rows)} initialFilter={sp.show ?? 'ALL'} initialQuery={sp.q ?? ''} />
      </div>
    </>
  )
}
