import TopNav from '@/components/layout/TopNav'
import CompareView from '@/components/redev/CompareView'
import { ButtonLink, Card, EmptyState } from '@/components/ui'
import { pageContext } from '@/lib/context'
import { can } from '@/lib/authz'
import { compareUnits, loadOffers } from '@/lib/redev/proposals'
import { committee } from '@/lib/redev/share'
import { whatsappConfigured } from '@/lib/whatsapp'

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ ids?: string }> }) {
  const { db, role, society } = await pageContext()
  const ids = ((await searchParams).ids ?? '').split(',').filter(Boolean)
  const canSend = can(role, 'redevelopment')
  const [offers, units, members] = await Promise.all([loadOffers(db, ids), compareUnits(db), canSend ? committee(db) : Promise.resolve([])])
  return (
    <>
      <TopNav title="Compare proposals" subtitle={society.name} />
      <div className="admin-content">
        {offers.length < 2 ? (
          <Card className="p-5">
            <EmptyState title="Choose the proposals to compare">
              <p>Tick two to five proposals on the Redevelopment page.</p>
              <ButtonLink href="/redevelopment" variant="primary" className="mt-2">Choose proposals</ButtonLink>
            </EmptyState>
          </Card>
        ) : (
          <CompareView offers={offers} units={units} marketRatePaise={society.redevMarketRatePaise} canSend={canSend} committee={members} whatsappLive={whatsappConfigured()} />
        )}
      </div>
    </>
  )
}
