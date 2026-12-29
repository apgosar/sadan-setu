import TopNav from '@/components/layout/TopNav'
import ConsentRegister from '@/components/redev/ConsentRegister'
import RedevTabs from '@/components/redev/RedevTabs'
import { can } from '@/lib/authz'
import { pageContext } from '@/lib/context'
import { consentRegister } from '@/lib/redev/consent'

export default async function RedevConsentPage() {
  const { db, role, society } = await pageContext()
  const [rows, papers] = await Promise.all([consentRegister(db), db.document.groupBy({ by: ['entityId'], where: { entityType: 'redevConsent' }, _count: { _all: true } })])
  return (
    <>
      <TopNav title="Redevelopment" subtitle={society.name} />
      <div className="admin-content">
        <RedevTabs active="consent" />
        <ConsentRegister rows={rows.map((r) => ({ ...r, papers: papers.find((p) => p.entityId === r.id)?._count._all ?? 0 }))} percent={society.redevConsentPercent} canEdit={can(role, 'redevelopment')} />
      </div>
    </>
  )
}
