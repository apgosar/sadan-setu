import TopNav from '@/components/layout/TopNav'
import ProposalForm from '@/components/redev/ProposalForm'
import { pageContext } from '@/lib/context'
import { compareUnits } from '@/lib/redev/proposals'

export default async function NewProposalPage() {
  const { db, society } = await pageContext('redevelopment')
  const units = await compareUnits(db)
  return (
    <>
      <TopNav title="Add proposal" subtitle={society.name} />
      <div className="admin-content">
        <ProposalForm proposal={null} units={units} marketRatePaise={society.redevMarketRatePaise} canEdit />
      </div>
    </>
  )
}
