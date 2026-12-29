import TopNav from '@/components/layout/TopNav'
import ComplaintList from '@/components/office/ComplaintList'
import { can } from '@/lib/authz'
import { isoDay } from '@/lib/billing/periods'
import { pageContext } from '@/lib/context'
import { isOpen } from '@/lib/member/complaints'
import { unitsInOrder } from '@/lib/reports/dues'
import { complaintKindLabel } from '@/lib/status'

export default async function ComplaintsPage() {
  const { db, role, society } = await pageContext()
  const [rows, units] = await Promise.all([db.complaint.findMany({ orderBy: { createdAt: 'desc' }, take: 1000, include: { unit: { select: { unitNumber: true } } } }), unitsInOrder(db)])
  return (
    <>
      <TopNav title="Complaints" subtitle={society.name} />
      <div className="admin-content">
        <ComplaintList canEdit={can(role, 'office')} units={units.map((u) => ({ value: u.id, label: [u.unitNumber, u.member].filter(Boolean).join(' · ') }))}
          complaints={rows.map((c) => ({ id: c.id, number: c.number, unit: c.unit.unitNumber, kind: complaintKindLabel(c.category), subject: c.subject, status: c.status, open: isOpen(c.status), date: isoDay(c.createdAt), by: c.raisedBy }))} />
      </div>
    </>
  )
}
