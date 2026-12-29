import TopNav from '@/components/layout/TopNav'
import LetterList from '@/components/office/LetterList'
import { can } from '@/lib/authz'
import { isoDay } from '@/lib/billing/periods'
import { pageContext } from '@/lib/context'
import { letterKindLabel } from '@/lib/office/letter-templates'
import { unitsInOrder } from '@/lib/reports/dues'

/** Letters written on the society's letterhead. ?unit=<id> opens a new one for that unit. */
export default async function LettersPage({ searchParams }: { searchParams: Promise<{ unit?: string }> }) {
  const { db, role, society } = await pageContext()
  const [{ unit }, letters, units] = await Promise.all([
    searchParams, db.letter.findMany({ orderBy: [{ createdAt: 'desc' }], take: 500, include: { unit: { select: { unitNumber: true } } } }), unitsInOrder(db),
  ])
  return (
    <>
      <TopNav title="Letters" subtitle={society.name} />
      <div className="admin-content">
        <LetterList letters={letters.map((l) => ({ id: l.id, number: l.number, kind: letterKindLabel(l.kind), date: isoDay(l.letterDate), to: l.toName, subject: l.subject, unit: l.unit?.unitNumber ?? null, status: l.status }))}
          units={units.map((u) => ({ value: u.id, label: [u.unitNumber, u.member].filter(Boolean).join(' · ') }))} forUnit={units.some((u) => u.id === unit) ? unit! : null} canEdit={can(role, 'office')} />
      </div>
    </>
  )
}
