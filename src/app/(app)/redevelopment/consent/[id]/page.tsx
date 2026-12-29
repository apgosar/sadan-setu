import { notFound } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import AttachedDocuments from '@/components/records/AttachedDocuments'
import RecordConsentButton from '@/components/redev/RecordConsent'
import { Alert, ButtonLink, Card, CardHeader, StatusBadge } from '@/components/ui'
import { can } from '@/lib/authz'
import { pageContext } from '@/lib/context'
import { attachedDocuments } from '@/lib/documents'
import { formatDate } from '@/lib/format'
import { plain } from '@/lib/plain'
import { consentRegister } from '@/lib/redev/consent'

/** One unit's vote and consent, with the signed paper. */
export default async function UnitConsentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { db, role } = await pageContext()
  const [rows, documents] = await Promise.all([consentRegister(db), attachedDocuments(db, 'redevConsent', id)])
  const row = rows.find((r) => r.id === id)
  if (!row) notFound()
  const canEdit = can(role, 'redevelopment')
  return (
    <>
      <TopNav title={`Unit ${row.unitNumber}`} subtitle="Redevelopment: vote and written consent" />
      <div className="admin-content">
        <div className="mb-4"><ButtonLink size="sm" href="/redevelopment/consent">All members</ButtonLink></div>
        {row.changedOwner && <Alert variant="warning" className="mb-4">The owners changed after this was recorded{row.givenBy && ` (it was from ${row.givenBy})`}. Ask the owners there now and record it again.</Alert>}
        <Card className="p-5 mb-4">
          <CardHeader title={row.member || 'No owner on record'} actions={canEdit ? <RecordConsentButton unit={{ id, unitNumber: row.unitNumber }} /> : undefined} />
          <dl className="kv-list">
            <div className="kv-row"><dt className="kv-label">Vote</dt><dd className="kv-value">{row.vote ? <StatusBadge kind="redevVote" status={row.vote} /> : 'Not recorded'}{row.votedOn && ` ${formatDate(row.votedOn)}`}</dd></div>
            <div className="kv-row"><dt className="kv-label">Written consent</dt><dd className="kv-value"><StatusBadge kind="redevConsent" status={row.consent} />{row.consentOn && ` ${formatDate(row.consentOn)}`}</dd></div>
            {row.note && <div className="kv-row"><dt className="kv-label">Note</dt><dd className="kv-value">{row.note}</dd></div>}
          </dl>
        </Card>
        <AttachedDocuments on="redevConsent" id={id} title="Signed consent" kinds={['REDEV_CONSENT', 'OTHER']} empty="Upload the signed consent letter" documents={plain(documents)} canEdit={canEdit} />
      </div>
    </>
  )
}
