import { notFound } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import ProposalForm from '@/components/redev/ProposalForm'
import ProposalDocuments from '@/components/redev/ProposalDocuments'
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
    db.document.findMany({ where: { entityType: 'proposal', entityId: id }, orderBy: { createdAt: 'asc' } }),
  ])
  const canEdit = can(role, 'redevelopment')
  return (
    <>
      <TopNav title={row.developerName} subtitle={society.name} />
      <div className="admin-content">
        <PageHeader eyebrow={<StatusBadge kind="proposal" status={row.status} />} subtitle="Change any term and the unit preview below follows" />
        <ProposalDocuments proposalId={id} documents={plain(documents)} canEdit={canEdit} />
        <ProposalForm proposal={offerTerms(row)} units={units} marketRatePaise={society.redevMarketRatePaise} canEdit={canEdit} />
      </div>
    </>
  )
}
