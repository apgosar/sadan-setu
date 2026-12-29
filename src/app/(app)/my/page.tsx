import Link from 'next/link'
import MemberPage from '@/components/member/MemberPage'
import MyUnitCard from '@/components/member/MyUnitCard'
import { Card, CardHeader, EmptyState } from '@/components/ui'
import { pageContext } from '@/lib/context'
import { formatDate } from '@/lib/format'
import { tr } from '@/lib/i18n'
import { currentLang } from '@/lib/i18n-server'
import { myUnits, shownNotices } from '@/lib/member/portal'

/** A member's first page: what they owe, how to pay, their bills and receipts, and what the society has on record. */
export default async function MyAccountPage() {
  const { db, society, user } = await pageContext('member')
  const [lang, units, notices] = await Promise.all([currentLang(), myUnits(db, society, user.mobile), shownNotices(db, 3)])
  return (
    <MemberPage lang={lang} active="account" title={tr(lang, 'My account')} subtitle={society.name}>
      {notices.length > 0 && (
        <Card className="p-5 mb-4">
          <CardHeader title={tr(lang, 'Notices')} actions={<Link href="/my/notices">{tr(lang, 'See all')}</Link>} />
          {notices.map((n) => <div key={n.id} className="pick-row"><Link href={`/my/notices#${n.id}`}>{n.title}</Link><span className="text-xs text-muted">{formatDate(n.publishedAt!)}</span></div>)}
        </Card>
      )}
      {units.length === 0 && <Card><EmptyState title={tr(lang, 'My account')}>{tr(lang, 'No unit is on record with your mobile number. Ask the society office.')}</EmptyState></Card>}
      {units.map((u) => <MyUnitCard key={u.id} unit={u} lang={lang} bank={[society.bankAccountName, society.bankName, society.bankAccountNumber, society.bankIfsc].filter(Boolean).join(' · ')} />)}
    </MemberPage>
  )
}
