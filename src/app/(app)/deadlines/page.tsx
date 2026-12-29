import TopNav from '@/components/layout/TopNav'
import DeadlineList from '@/components/office/DeadlineList'
import { can } from '@/lib/authz'
import { isoDay } from '@/lib/billing/periods'
import { pageContext } from '@/lib/context'
import { deadlineStatus, nextOn, STANDARD_DEADLINES } from '@/lib/office/standard-deadlines'
import { plain } from '@/lib/plain'

/** What the society has to do by a date, and what it has done. */
export default async function DeadlinesPage() {
  const { db, role, society } = await pageContext()
  const [open, done, documents] = await Promise.all([
    db.deadline.findMany({ where: { doneOn: null }, orderBy: { dueDate: 'asc' } }),
    db.deadline.findMany({ where: { doneOn: { not: null } }, orderBy: { doneOn: 'desc' }, take: 200 }),
    db.document.findMany({ where: { entityType: 'deadline' }, orderBy: { createdAt: 'asc' } }),
  ])
  const today = new Date()
  const used = new Set(open.map((d) => d.standardKey))
  return (
    <>
      <TopNav title="Deadlines" subtitle={society.name} />
      <div className="admin-content">
        <DeadlineList
          rows={[...open, ...done].map((d) => ({
            id: d.id, title: d.title, basis: d.basis, dueDate: isoDay(d.dueDate), repeatMonths: d.repeatMonths, remindDays: d.remindDays, status: deadlineStatus(d, today), doneOn: d.doneOn ? isoDay(d.doneOn) : null, doneNote: d.doneNote,
            documents: plain(documents.filter((x) => x.entityId === d.id)),
          }))}
          standard={STANDARD_DEADLINES.filter((s) => !used.has(s.key)).map((s) => ({ key: s.key, title: s.title, basis: s.basis, ask: s.ask ?? null, dueDate: s.on ? isoDay(nextOn(s.on, today)) : '' }))}
          canEdit={can(role, 'office')} />
      </div>
    </>
  )
}
