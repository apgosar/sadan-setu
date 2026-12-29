'use client'

import { MessageSquareReply, Plus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Button, Card, EmptyState, FilterChips, PageHeader, StatusBadge, useToast } from '@/components/ui'
import FormModal from '@/components/forms/FormModal'
import AttachedDocuments from '@/components/records/AttachedDocuments'
import type { DocumentRow } from '@/components/records/DocumentList'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { formatDate } from '@/lib/format'

interface Point { id: string; year: string; title: string; details: string | null; status: string; reply: string | null; raisedBy: string; raisedOn: string; repliedBy: string | null; repliedOn: string | null; documents: DocumentRow[] }

/** What the auditor asked, and the committee's answers. */
export default function AuditPoints({ points, years, canRaise, canReply }: { points: Point[]; years: string[]; canRaise: boolean; canReply: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const [show, setShow] = useState<'open' | 'all'>('open')
  const [dialog, setDialog] = useState<'new' | { reply: Point } | null>(null)
  const open = points.filter((p) => p.status !== 'CLOSED')
  const shown = show === 'open' ? open : points
  async function act(p: Point, action: 'close' | 'reopen') {
    try { await fetchJson(`/api/audit-points/${p.id}`, jsonRequest('PATCH', { action })); toast.success(action === 'close' ? 'Point closed' : 'Point opened again'); router.refresh() } catch (err) { toast.error(errorMessage(err)) }
  }
  return (
    <>
      <PageHeader subtitle="The auditor's questions and the committee's answers, with their papers" actions={canRaise ? <Button variant="primary" onClick={() => setDialog('new')}><Plus /> Add point</Button> : undefined} />
      <div className="toolbar"><FilterChips<'open' | 'all'> label="Show" value={show} onChange={setShow} options={[{ value: 'open', label: `Not closed (${open.length})` }, { value: 'all', label: 'All' }]} /></div>
      {shown.length === 0 && <Card><EmptyState title={points.length ? 'Every point is closed' : 'No audit points yet'}><p>Give the auditor their own sign-in on the Office Bearers page. They can then see the accounts and write their points here.</p></EmptyState></Card>}
      {shown.map((p) => (
        <section key={p.id} className="mb-4">
          <Card className="p-5">
            <div className="flex justify-between gap-3 wrap mb-2"><h3 className="card-title">{p.title}</h3><StatusBadge kind="auditPoint" status={p.status} /></div>
            <p className="text-xs text-muted">Year {p.year} · {p.raisedBy}, {formatDate(p.raisedOn)}</p>
            {p.details && <p className="pre-wrap mt-3">{p.details}</p>}
            {p.reply && <div className="quote mt-3"><p className="text-xs text-muted">Answer{p.repliedBy && ` by ${p.repliedBy}`}{p.repliedOn && `, ${formatDate(p.repliedOn)}`}</p><p className="pre-wrap">{p.reply}</p></div>}
            <div className="flex gap-2 wrap mt-3">
              {canReply && p.status !== 'CLOSED' && <Button size="sm" onClick={() => setDialog({ reply: p })}><MessageSquareReply /> {p.reply ? 'Change answer' : 'Answer'}</Button>}
              {canRaise && p.status !== 'CLOSED' && <Button size="sm" variant="ghost" onClick={() => act(p, 'close')}>Close point</Button>}
              {canRaise && p.status === 'CLOSED' && <Button size="sm" variant="ghost" onClick={() => act(p, 'reopen')}>Open again</Button>}
            </div>
            <AttachedPapers point={p} canEdit={canRaise} />
          </Card>
        </section>
      ))}
      {dialog === 'new' && (
        <FormModal title="Add audit point" url="/api/audit-points" done="Point added" onClose={() => setDialog(null)} initial={{ year: years[0] }}
          fields={[{ key: 'title', label: 'Point', required: true, placeholder: 'No bill for painting work' }, { key: 'year', label: 'Year of the accounts', type: 'select', required: true, options: years.map((y) => ({ value: y, label: y })) }, { key: 'details', label: 'Details', type: 'textarea', rows: 4 }]} />
      )}
      {dialog && dialog !== 'new' && (
        <FormModal title="Answer" subtitle={dialog.reply.title} url={`/api/audit-points/${dialog.reply.id}`} method="PATCH" extra={{ action: 'reply' }} initial={{ reply: dialog.reply.reply ?? '' }} done="Answer saved" onClose={() => setDialog(null)}
          fields={[{ key: 'reply', label: 'Answer', type: 'textarea', rows: 6, required: true }]} />
      )}
    </>
  )
}

function AttachedPapers({ point, canEdit }: { point: Point; canEdit: boolean }) {
  const [open, setOpen] = useState(false)
  if (!open) return <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Papers ({point.documents.length})</Button>
  return <AttachedDocuments on="auditPoint" id={point.id} title="Papers" kinds={['EXPENSE_BILL', 'AUDIT_REPORT', 'OTHER']} empty="Upload the bill or the paper asked for" documents={point.documents} canEdit={canEdit} />
}
