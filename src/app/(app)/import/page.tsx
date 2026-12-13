import TopNav from '@/components/layout/TopNav'
import { pageContext } from '@/lib/context'
import ImportUnits from './ImportUnits'

export default async function ImportPage() {
  const { society } = await pageContext('manage')
  return (
    <>
      <TopNav title="Import from Excel" subtitle={society.name} />
      <div className="admin-content">
        <ImportUnits />
      </div>
    </>
  )
}
