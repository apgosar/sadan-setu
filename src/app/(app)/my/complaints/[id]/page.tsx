import { notFound } from 'next/navigation'
import ComplaintThread from '@/components/member/ComplaintThread'
import MemberPage from '@/components/member/MemberPage'
import { MyPhotos, MyReply } from '@/components/member/MyReply'
import { Card, StatusBadge } from '@/components/ui'
import { pageContext } from '@/lib/context'
import { attachedDocuments } from '@/lib/documents'
import { formatDate } from '@/lib/format'
import { tr, trAny } from '@/lib/i18n'
import { currentLang } from '@/lib/i18n-server'
import { myComplaint } from '@/lib/member/access'
import { isOpen } from '@/lib/member/complaints'
import { plain } from '@/lib/plain'
import { complaintKindLabel } from '@/lib/status'

export default async function MyComplaintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { db, society, user } = await pageContext('member')
  const c = await myComplaint(db, user.mobile, id).catch(() => null)
  if (!c) notFound()
  const [lang, unit, updates, photos] = await Promise.all([
    currentLang(), db.unit.findUniqueOrThrow({ where: { id: c.unitId }, select: { unitNumber: true } }), db.complaintUpdate.findMany({ where: { complaintId: id }, orderBy: { createdAt: 'asc' } }), attachedDocuments(db, 'complaint', id),
  ])
  return (
    <MemberPage lang={lang} active="complaints" title={c.number} subtitle={society.name}>
      <Card className="p-5 mb-4">
        <div className="flex justify-between gap-3 wrap"><h2 className="card-title">{c.subject}</h2><StatusBadge kind="complaint" status={c.status} lang={lang} /></div>
        <p className="text-xs text-muted">{unit.unitNumber} · {trAny(lang, complaintKindLabel(c.category))} · {tr(lang, 'Raised')} {formatDate(c.createdAt)}, {c.raisedBy}</p>
        {c.details && <p className="pre-wrap mt-3">{c.details}</p>}
      </Card>
      <MyPhotos id={id} lang={lang} photos={plain(photos)} canAdd={isOpen(c.status)} />
      <ComplaintThread updates={updates} lang={lang} />
      <MyReply id={id} lang={lang} open={isOpen(c.status)} />
    </MemberPage>
  )
}
