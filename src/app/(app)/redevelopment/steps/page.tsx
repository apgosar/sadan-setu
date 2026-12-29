import TopNav from '@/components/layout/TopNav'
import RedevTabs from '@/components/redev/RedevTabs'
import StepTracker from '@/components/redev/StepTracker'
import { can } from '@/lib/authz'
import { dayOf, isoDay } from '@/lib/billing/periods'
import { pageContext } from '@/lib/context'
import { plain } from '@/lib/plain'
import { stepList } from '@/lib/redev/consent'

export default async function RedevStepsPage() {
  const { db, role, society } = await pageContext()
  const [steps, documents] = await Promise.all([stepList(db), db.document.findMany({ where: { entityType: 'redevStep' }, orderBy: { createdAt: 'desc' } })])
  return (
    <>
      <TopNav title="Redevelopment" subtitle={society.name} />
      <div className="admin-content">
        <RedevTabs active="steps" />
        <StepTracker steps={steps.map((s) => ({ ...s, documents: plain(documents.filter((d) => d.entityId === s.key)) }))} today={isoDay(dayOf(new Date()))} canEdit={can(role, 'redevelopment')} />
      </div>
    </>
  )
}
