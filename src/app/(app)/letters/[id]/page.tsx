import { notFound } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import LetterEditor from '@/components/office/LetterEditor'
import AttachedDocuments from '@/components/records/AttachedDocuments'
import { StatusBadge } from '@/components/ui'
import { can } from '@/lib/authz'
import { isoDay } from '@/lib/billing/periods'
import { pageContext } from '@/lib/context'
import { attachedDocuments } from '@/lib/documents'
import { letterKindLabel } from '@/lib/office/letter-templates'
import { plain } from '@/lib/plain'

export default async function LetterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { db, role, society } = await pageContext()
  const [letter, documents] = await Promise.all([db.letter.findUnique({ where: { id }, include: { unit: { select: { id: true, unitNumber: true } } } }), attachedDocuments(db, 'letter', id)])
  if (!letter) notFound()
  const canEdit = can(role, 'office')
  return (
    <>
      <TopNav title={letter.number ?? 'Draft letter'} subtitle={`${letterKindLabel(letter.kind)}${letter.unit ? ` · ${letter.unit.unitNumber}` : ''}`} />
      <div className="admin-content">
        <LetterEditor letter={{ id, status: letter.status, number: letter.number, letterDate: isoDay(letter.letterDate), toName: letter.toName, subject: letter.subject, body: letter.body, cancelNote: letter.cancelNote }} unit={letter.unit}
          societyName={society.name} withStatement={letter.kind === 'DUES_NOTICE'} badge={<StatusBadge kind="letter" status={letter.status} />} canEdit={canEdit} />
        {letter.status !== 'DRAFT' && <AttachedDocuments on="letter" id={id} title="Signed copy" kinds={['LETTER_COPY', 'OTHER']} empty="Upload the signed letter, or the acknowledgement" documents={plain(documents)} canEdit={canEdit} />}
      </div>
    </>
  )
}
