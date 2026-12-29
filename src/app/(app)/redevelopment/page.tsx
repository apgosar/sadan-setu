import TopNav from '@/components/layout/TopNav'
import RedevTabs from '@/components/redev/RedevTabs'
import ProposalsList from '@/components/redev/ProposalsList'
import { pageContext } from '@/lib/context'
import { can } from '@/lib/authz'
import { offerTerms } from '@/lib/redev/proposals'

export default async function RedevelopmentPage() {
  const { db, role, society } = await pageContext()
  const [rows, docs] = await Promise.all([
    db.redevProposal.findMany({ orderBy: [{ receivedOn: 'desc' }, { createdAt: 'desc' }] }),
    db.document.groupBy({ by: ['entityId'], where: { entityType: 'proposal' }, _count: { _all: true } }),
  ])
  const docCount = new Map(docs.map((d) => [d.entityId, d._count._all]))
  const proposals = rows.map((r) => ({ ...offerTerms(r), documents: docCount.get(r.id) ?? 0 }))
  return (
    <>
      <TopNav title="Redevelopment" subtitle={society.name} />
      <div className="admin-content">
        <RedevTabs active="proposals" />
        <ProposalsList proposals={proposals} canEdit={can(role, 'redevelopment')} marketRatePaise={society.redevMarketRatePaise} />
      </div>
    </>
  )
}
