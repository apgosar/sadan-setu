import Link from 'next/link'
import MemberPage from '@/components/member/MemberPage'
import NewComplaint from '@/components/member/NewComplaint'
import { Card, EmptyState, StatusBadge } from '@/components/ui'
import { pageContext } from '@/lib/context'
import { formatDate } from '@/lib/format'
import { tr, trAny } from '@/lib/i18n'
import { currentLang } from '@/lib/i18n-server'
import { memberUnits } from '@/lib/member/access'
import { myComplaints } from '@/lib/member/portal'
import { complaintKindLabel } from '@/lib/status'

/** ?new=RECORDS&unit=<id> opens the form (from "Something wrong?" on the account page) */
export default async function MyComplaintsPage({ searchParams }: { searchParams: Promise<{ new?: string; unit?: string }> }) {
  const { db, society, user } = await pageContext('member')
  const [lang, asked, complaints, mine] = await Promise.all([currentLang(), searchParams, myComplaints(db, user.mobile), memberUnits(db, user.mobile)])
  const units = await db.unit.findMany({ where: { id: { in: mine.map((m) => m.id) } }, orderBy: { unitNumber: 'asc' }, select: { id: true, unitNumber: true } })
  return (
    <MemberPage lang={lang} active="complaints" title={tr(lang, 'Complaints')} subtitle={society.name}>
      <div className="flex justify-between items-center gap-3 wrap mb-4">
        <p className="text-muted">{tr(lang, 'Your complaints and requests to the society')}</p>
        {units.length > 0 && <NewComplaint key={`${asked.new}:${asked.unit}`} lang={lang} units={units} kind={asked.new} unitId={asked.unit} />}
      </div>
      {complaints.length === 0 && <Card><EmptyState title={tr(lang, 'No complaints yet')} /></Card>}
      {complaints.map((c) => (
        <Card key={c.id} className="p-5 mb-3">
          <div className="flex justify-between gap-3 wrap"><Link href={`/my/complaints/${c.id}`} className="font-semibold">{c.subject}</Link><StatusBadge kind="complaint" status={c.status} lang={lang} /></div>
          <p className="text-xs text-muted mt-2">{c.number} · {c.unit.unitNumber} · {trAny(lang, complaintKindLabel(c.category))} · {formatDate(c.createdAt)}</p>
        </Card>
      ))}
    </MemberPage>
  )
}
