import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import TopNav from '@/components/layout/TopNav'
import { Card, CardHeader, PageHeader } from '@/components/ui'
import { pageContext } from '@/lib/context'
import { reportsFor } from '@/lib/reports/registry'

/** Every report the signed-in person may open, by subject. */
export default async function ReportsPage() {
  const { role, society } = await pageContext()
  const reports = reportsFor(role)
  const groups = [...new Set(reports.map((r) => r.group))]
  return (
    <>
      <TopNav title="Reports" subtitle={society.name} />
      <div className="admin-content">
        <PageHeader subtitle="Open a report to choose its dates, then save it as Excel or PDF" />
        <div className="flex dir-col gap-4">
          {groups.map((g) => (
            <Card key={g} className="p-5">
              <CardHeader title={g} />
              <div className="report-links">
                {reports.filter((r) => r.group === g).map((r) => (
                  <Link key={r.key} href={`/reports/${r.key}`} className="choice-row">
                    <span className="min-w-0"><span className="choice-title">{r.title}</span><span className="choice-meta">{r.about}</span></span>
                    <ChevronRight aria-hidden="true" />
                  </Link>
                ))}
              </div>
            </Card>
          ))}
        </div>
      </div>
    </>
  )
}
