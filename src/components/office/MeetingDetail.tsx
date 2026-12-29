'use client'

import { ArrowDown, ArrowUp, FileText, Pencil, Plus, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Alert, Button, ButtonLink, Card, CardHeader, EmptyState, PageHeader, StatusBadge, useConfirm, useToast } from '@/components/ui'
import FormModal, { type FormField } from '@/components/forms/FormModal'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { formatDate } from '@/lib/format'
import { RESOLUTION_RESULT } from '@/lib/status'
import { MEETING_FIELDS } from './meeting-fields'

interface Meeting { id: string; kind: string; kindLabel: string; title: string; meetingDate: string; startTime: string; venue: string; noticeDate: string | null; status: string; membersTotal: number | null; membersPresent: number | null; chairedBy: string | null; minutes: string | null; isPast: boolean }
interface Item { id: string; title: string; details: string | null; resolution: string | null; proposedBy: string | null; secondedBy: string | null; votesFor: number | null; votesAgainst: number | null; result: string | null }

const text = (v: string | number | null) => (v === null ? '' : String(v))
const AGENDA_FIELDS: FormField[] = [{ key: 'title', label: 'Matter', type: 'textarea', rows: 2, required: true }, { key: 'details', label: 'Explanation in the notice', type: 'textarea', rows: 3 }]
const DECISION_FIELDS: FormField[] = [
  { key: 'resolution', label: 'What was resolved', type: 'textarea', rows: 5, placeholder: 'Resolved that …' }, { key: 'proposedBy', label: 'Proposed by', half: true }, { key: 'secondedBy', label: 'Seconded by', half: true },
  { key: 'votesFor', label: 'Votes for', type: 'number', half: true }, { key: 'votesAgainst', label: 'Votes against', type: 'number', half: true }, { key: 'result', label: 'Result', type: 'select', half: true, options: Object.entries(RESOLUTION_RESULT).map(([value, s]) => ({ value, label: s.label })) },
]
const Row = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="kv-row"><span className="kv-label">{label}</span><span className="kv-value">{children}</span></div>

export default function MeetingDetail({ meeting: m, items, total, quorum, quorumRule, warnings, next, previousId, canEdit }: {
  meeting: Meeting; items: Item[]; total: number
  /** null = it goes ahead with whoever comes */
  quorum: number | null
  quorumRule: string; warnings: string[]; next: { id: string; date: string } | null; previousId: string | null; canEdit: boolean
}) {
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()
  const [dialog, setDialog] = useState<'edit' | 'held' | 'adjourn' | 'item' | null>(null)
  const [item, setItem] = useState<{ item: Item; as: 'agenda' | 'decision' } | null>(null)
  const [busy, setBusy] = useState(false)
  const planned = m.status === 'PLANNED'
  const live = canEdit && (planned || m.status === 'HELD')

  async function act(work: () => Promise<unknown>, message: string, to?: string) {
    setBusy(true)
    try { await work(); toast.success(message); if (to) router.push(to); else router.refresh() } catch (err) { toast.error(errorMessage(err)) } finally { setBusy(false) }
  }
  const status = (action: string) => fetchJson(`/api/meetings/${m.id}/status`, jsonRequest('POST', { action }))
  async function cancel() {
    if (await confirm({ title: 'Cancel this meeting?', message: 'It stays in the record, marked cancelled.', confirmLabel: 'Cancel meeting', danger: true })) await act(() => status('cancel'), 'Meeting cancelled')
  }
  async function remove() {
    if (await confirm({ title: 'Delete this meeting?', message: 'The meeting and its agenda are deleted.', confirmLabel: 'Delete', danger: true })) await act(() => fetchJson(`/api/meetings/${m.id}`, { method: 'DELETE' }), 'Deleted', '/meetings')
  }
  const move = (i: number, by: number) => {
    const ids = items.map((x) => x.id)
    ;[ids[i], ids[i + by]] = [ids[i + by], ids[i]]
    return act(() => fetchJson(`/api/meetings/${m.id}/items`, jsonRequest('PUT', { ids })), 'Order changed')
  }
  const itemValues = (i: Item) => Object.fromEntries((['title', 'details', 'resolution', 'proposedBy', 'secondedBy', 'votesFor', 'votesAgainst', 'result'] as const).map((k) => [k, text(i[k])]))

  return (
    <>
      <PageHeader eyebrow={<StatusBadge kind="meeting" status={m.status} />} actions={(
        <>
          {canEdit && planned && !m.noticeDate && <Button variant="ghost" onClick={remove} disabled={busy}><Trash2 /> Delete</Button>}
          {canEdit && planned && m.noticeDate && <Button variant="ghost" onClick={cancel} disabled={busy}>Cancel meeting</Button>}
          {canEdit && (m.status === 'HELD' || m.status === 'CANCELLED') && <Button variant="ghost" disabled={busy} onClick={() => act(() => status('reopen'), 'Meeting opened again')}>Open again</Button>}
          {canEdit && planned && <Button onClick={() => setDialog('edit')}><Pencil /> Change</Button>}
          {canEdit && planned && m.isPast && <Button onClick={() => setDialog('adjourn')}>No quorum: adjourn</Button>}
          {canEdit && planned && m.isPast && <Button variant="primary" onClick={() => setDialog('held')}>Meeting held</Button>}
        </>
      )} />
      {warnings.length > 0 && <Alert variant="warning" className="mb-4">{warnings.map((w) => <div key={w}>{w}</div>)}</Alert>}
      {next && <Alert variant="info" className="mb-4">Adjourned to <Link href={`/meetings/${next.id}`}>{next.date}</Link></Alert>}
      {previousId && <Alert variant="info" className="mb-4">This continues <Link href={`/meetings/${previousId}`}>an adjourned meeting</Link></Alert>}

      <div className="grid grid-2 gap-4 mb-4">
        <Card className="p-5">
          <CardHeader title={m.kindLabel} />
          <div className="kv-list">
            <Row label="When">{formatDate(m.meetingDate)}, {m.startTime}</Row>
            <Row label="Where">{m.venue}</Row>
            <Row label="Notice sent on">{m.noticeDate ? formatDate(m.noticeDate) : 'Not yet'}</Row>
            <Row label="Entitled to attend">{total}</Row>
            <Row label="Quorum">{quorum === null ? 'Whoever comes (adjourned meeting)' : quorum}</Row>
            {m.membersPresent !== null && <Row label="Present">{m.membersPresent}</Row>}
            {m.chairedBy && <Row label="Chaired by">{m.chairedBy}</Row>}
          </div>
          {quorum !== null && <p className="text-xs text-muted mt-3">Quorum: {quorumRule}. Your own bye-laws may ask for more.</p>}
        </Card>
        <Card className="p-5">
          <CardHeader title="Print" />
          <p className="text-sm text-muted mb-3">On the society&apos;s letterhead, made from what is on this page.</p>
          <div className="flex gap-2 wrap">
            <ButtonLink href={`/api/meetings/${m.id}/notice`} target="_blank" rel="noreferrer"><FileText /> Notice</ButtonLink>
            <ButtonLink href={`/api/meetings/${m.id}/attendance`} target="_blank" rel="noreferrer"><FileText /> Attendance sheet</ButtonLink>
            <ButtonLink href={`/api/meetings/${m.id}/minutes`} target="_blank" rel="noreferrer"><FileText /> Minutes</ButtonLink>
          </div>
        </Card>
      </div>

      <Card className="p-5 mb-4">
        <CardHeader title="Agenda and decisions" actions={live ? <Button size="sm" onClick={() => setDialog('item')}><Plus /> Add matter</Button> : undefined} />
        {items.length === 0 && <EmptyState dashed>No matters on the agenda yet</EmptyState>}
        <ol className="agenda">
          {items.map((i, n) => (
            <li key={i.id} className="agenda-item">
              <div className="font-semibold">{n + 1}. {i.title} {i.result && <StatusBadge kind="resolution" status={i.result} />}</div>
              {i.details && <p className="text-sm text-muted pre-wrap">{i.details}</p>}
              {i.resolution && <p className="text-sm pre-wrap">{i.resolution}</p>}
              {(i.proposedBy || i.secondedBy || i.votesFor !== null || i.votesAgainst !== null) && (
                <p className="text-xs text-muted">{[i.proposedBy && `Proposed by ${i.proposedBy}`, i.secondedBy && `seconded by ${i.secondedBy}`, (i.votesFor !== null || i.votesAgainst !== null) && `${i.votesFor ?? 0} for, ${i.votesAgainst ?? 0} against`].filter(Boolean).join(' · ')}</p>
              )}
              {live && (
                <div className="flex gap-1 wrap">
                  {m.isPast && <Button size="sm" onClick={() => setItem({ item: i, as: 'decision' })}>{i.resolution || i.result ? 'Change decision' : 'Record decision'}</Button>}
                  <Button size="sm" variant="ghost" icon aria-label={`Change matter ${n + 1}`} onClick={() => setItem({ item: i, as: 'agenda' })}><Pencil /></Button>
                  {planned && <Button size="sm" variant="ghost" icon aria-label={`Move matter ${n + 1} up`} disabled={busy || n === 0} onClick={() => move(n, -1)}><ArrowUp /></Button>}
                  {planned && <Button size="sm" variant="ghost" icon aria-label={`Move matter ${n + 1} down`} disabled={busy || n === items.length - 1} onClick={() => move(n, 1)}><ArrowDown /></Button>}
                  {planned && <Button size="sm" variant="ghost" icon aria-label={`Delete matter ${n + 1}`} disabled={busy} onClick={async () => { if (await confirm({ title: 'Delete this matter?', message: i.title, confirmLabel: 'Delete', danger: true })) await act(() => fetchJson(`/api/meeting-items/${i.id}`, { method: 'DELETE' }), 'Deleted') }}><Trash2 /></Button>}
                </div>
              )}
            </li>
          ))}
        </ol>
        {m.minutes && <p className="text-sm pre-wrap mt-3">{m.minutes}</p>}
      </Card>

      {dialog === 'edit' && <FormModal title="Change the meeting" size="lg" fields={MEETING_FIELDS} initial={{ kind: m.kind, title: m.title, meetingDate: m.meetingDate, startTime: m.startTime, venue: m.venue, noticeDate: m.noticeDate ?? '', membersTotal: text(m.membersTotal) }} url={`/api/meetings/${m.id}`} method="PUT" onClose={() => setDialog(null)} />}
      {dialog === 'item' && <FormModal title="Add a matter" fields={AGENDA_FIELDS} url={`/api/meetings/${m.id}/items`} done="Added" onClose={() => setDialog(null)} />}
      {dialog === 'held' && <FormModal title="Meeting held" intro={quorum === null ? 'This adjourned meeting goes ahead with whoever came.' : `The quorum is ${quorum} of ${total}.`} extra={{ action: 'held' }} url={`/api/meetings/${m.id}/status`} done="Recorded"
        fields={[{ key: 'membersPresent', label: 'Members present', type: 'number', required: true, half: true }, { key: 'chairedBy', label: 'Chaired by', required: true, half: true }, { key: 'minutes', label: 'Anything else for the minutes', type: 'textarea', rows: 4 }]}
        initial={{ membersPresent: text(m.membersPresent), chairedBy: m.chairedBy ?? '', minutes: m.minutes ?? '' }} onClose={() => setDialog(null)} />}
      {dialog === 'adjourn' && <FormModal title="Adjourn the meeting" intro="A new meeting is made with the same agenda. A general meeting is held again 7 to 30 days later." extra={{ action: 'adjourn' }} url={`/api/meetings/${m.id}/status`} submitLabel="Adjourn" done="Meeting adjourned"
        fields={[{ key: 'membersPresent', label: 'Members who came', type: 'number', half: true }, { key: 'meetingDate', label: 'New date', type: 'date', required: true, half: true }, { key: 'startTime', label: 'Time', type: 'time', required: true, half: true }, { key: 'venue', label: 'Where', required: true }]}
        initial={{ startTime: m.startTime, venue: m.venue }} onDone={(d) => router.push(`/meetings/${d.id}`)} onClose={() => setDialog(null)} />}
      {item && <FormModal title={item.as === 'decision' ? 'Record the decision' : 'Change the matter'} subtitle={item.as === 'decision' ? item.item.title : undefined} fields={item.as === 'decision' ? DECISION_FIELDS : AGENDA_FIELDS} initial={itemValues(item.item)}
        extra={Object.fromEntries((item.as === 'decision' ? ['title', 'details'] : DECISION_FIELDS.map((f) => f.key)).map((k) => [k, itemValues(item.item)[k]]))} url={`/api/meeting-items/${item.item.id}`} method="PUT" onClose={() => setItem(null)} />}
    </>
  )
}
