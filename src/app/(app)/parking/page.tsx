import TopNav from '@/components/layout/TopNav'
import { pageContext } from '@/lib/context'
import { can } from '@/lib/authz'
import { plain } from '@/lib/plain'
import ParkingSlots from './ParkingSlots'

export default async function ParkingPage() {
  const { db, role, society } = await pageContext()
  const slots = await db.parkingSlot.findMany({
    orderBy: { code: 'asc' },
    include: {
      allotments: { where: { toDate: null }, include: { unit: { select: { id: true, unitNumber: true } } } },
      vehicles: { where: { isActive: true }, select: { registrationNo: true } },
    },
  })
  const rows = slots
    .map((s) => ({
      id: s.id, code: s.code, location: s.location, kind: s.kind, covered: s.covered, notes: s.notes,
      unit: s.allotments[0]?.unit ?? null,
      vehicles: s.vehicles.map((v) => v.registrationNo),
    }))
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
  const allotted = rows.filter((r) => r.unit).length
  return (
    <>
      <TopNav title="Parking" subtitle={`${society.name} · ${allotted} of ${rows.length} slots allotted`} />
      <div className="admin-content">
        <ParkingSlots rows={plain(rows)} canManage={can(role, 'manage')} />
      </div>
    </>
  )
}
