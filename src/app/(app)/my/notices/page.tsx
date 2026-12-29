import MemberPage from '@/components/member/MemberPage'
import DocumentList from '@/components/records/DocumentList'
import { Card, EmptyState } from '@/components/ui'
import { pageContext } from '@/lib/context'
import { formatDate } from '@/lib/format'
import { tr } from '@/lib/i18n'
import { currentLang } from '@/lib/i18n-server'
import { shownNotices } from '@/lib/member/portal'
import { plain } from '@/lib/plain'

export default async function MyNoticesPage() {
  const { db, society } = await pageContext('member')
  const [lang, notices] = await Promise.all([currentLang(), shownNotices(db)])
  const papers = await db.document.findMany({ where: { entityType: 'notice', entityId: { in: notices.map((n) => n.id) } }, orderBy: { createdAt: 'asc' } })
  return (
    <MemberPage lang={lang} active="notices" title={tr(lang, 'Notices from the society')} subtitle={society.name}>
      {notices.length === 0 && <Card><EmptyState title={tr(lang, 'No notices now')} /></Card>}
      {notices.map((n) => (
        <Card key={n.id} id={n.id} className="p-5 mb-4">
          <h2 className="card-title">{n.title}</h2>
          <p className="text-xs text-muted mb-3">{formatDate(n.publishedAt!)}</p>
          <p className="pre-wrap">{n.body}</p>
          <DocumentList documents={plain(papers.filter((p) => p.entityId === n.id))} canEdit={false} compact />
        </Card>
      ))}
    </MemberPage>
  )
}
