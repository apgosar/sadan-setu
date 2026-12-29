import { notFound } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import ProposalForm from '@/components/redev/ProposalForm'
import AttachedDocuments from '@/components/records/AttachedDocuments'
import { attachedDocuments } from '@/lib/documents'
import { PageHeader, StatusBadge } from '@/components/ui'
import { pageContext } from '@/lib/context'
import { can } from '@/lib/authz'
import { plain } from '@/lib/plain'
import { compareUnits, offerTerms } from '@/lib/redev/proposals'

export default async function ProposalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { db, role, society } = await pageContext()
  const row = await db.redevProposal.findUnique({ where: { id } })
  if (!row) notFound()
  const [units, documents] = await Promise.all([
    compareUnits(db),
    attachedDocuments(db, 'proposal', id),
  ])
  const canEdit = can(role, 'redevelopment')
  return (
    <>
      <TopNav title={row.developerName} subtitle={society.name} />
      <div className="admin-content">
        <PageHeader eyebrow={<StatusBadge kind="proposal" status={row.status} />} subtitle="Change any term and the unit preview below follows" />
        <AttachedDocuments on="proposal" id={id} title="Offer papers" kinds={['REDEV_OFFER', 'REDEV_DRAWINGS', 'OTHER']} empty="Upload the developer's offer letter so the committee can check the terms against it" documents={plain(documents)} canEdit={canEdit} />
        <ProposalForm proposal={offerTerms(row)} units={units} marketRatePaise={society.redevMarketRatePaise} canEdit={canEdit} />
      </div>
    </>
  )
}
