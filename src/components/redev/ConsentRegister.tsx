'use client'

import { FileText, Settings2 } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import FormModal from '@/components/forms/FormModal'
import { Alert, Button, ButtonLink, Card, CheckboxField, EmptyRow, FilterChips, Input, PageHeader, StatCard, StatusBadge, Table, Td } from '@/components/ui'
import { formatDate } from '@/lib/format'
import type { ConsentView } from '@/lib/redev/consent'
import { consentCount } from '@/lib/redev/steps'
import { RecordConsent } from './RecordConsent'

type Row = ConsentView & { papers: number }
type Show = 'all' | 'awaited' | 'given' | 'refused' | 'changed'

/** How each member voted, whose written consent is in, and how many more are needed. */
export default function ConsentRegister({ rows, percent, canEdit }: { rows: Row[]; percent: number; canEdit: boolean }) {
  const [show, setShow] = useState<Show>('all')
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [dialog, setDialog] = useState<'record' | 'percent' | null>(null)
  const count = consentCount(rows, percent)
  const lists: Record<Show, Row[]> = {
    all: rows, awaited: rows.filter((r) => r.consent === 'PENDING'), given: rows.filter((r) => r.consent === 'GIVEN' && !r.changedOwner), refused: rows.filter((r) => r.consent === 'REFUSED'), changed: rows.filter((r) => r.changedOwner),
  }
  const q = query.trim().toLowerCase()
  const shown = lists[show].filter((r) => !q || [r.unitNumber, r.member, r.building].some((v) => v.toLowerCase().includes(q)))
  const allPicked = shown.length > 0 && shown.every((r) => picked.includes(r.id))
  const togglePicked = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const forPicked = rows.filter((r) => picked.includes(r.id))
  return (
    <>
      <PageHeader subtitle={`Written consent is needed from ${percent}% of all members, counting one for each unit`} actions={(
        <>
          <ButtonLink href="/reports/redev-consent"><FileText /> Report</ButtonLink>
          {canEdit && <Button onClick={() => setDialog('percent')}><Settings2 /> Percent needed</Button>}
          {canEdit && <Button variant="primary" disabled={picked.length === 0} onClick={() => setDialog('record')}>Record for {picked.length || 'ticked'} {picked.length === 1 ? 'unit' : 'units'}</Button>}
        </>
      )} />
      <div className="grid grid-tiles gap-4 mb-4">
        <StatCard label="Consents given" value={`${count.given}/${count.needed}`} tone={count.short ? 'warning' : undefined} note={count.short ? `${count.short} more needed` : 'enough'} />
        <StatCard label="Voted in favour" value={count.votedFor} tone={count.votedFor < count.needed ? 'warning' : undefined} note={`${count.votedAgainst} against, of ${count.members} units`} />
        <StatCard label="Refused" value={count.refused} />
      </div>
      {count.withoutVote > 0 && <Alert variant="warning" className="mb-4">{count.withoutVote} {count.withoutVote === 1 ? 'consent is' : 'consents are'} from members not recorded as voting in favour. Consents are taken from those who voted in favour, so check the votes.</Alert>}
      {count.ownerChanged > 0 && <Alert variant="warning" className="mb-4">The owners of {count.ownerChanged} {count.ownerChanged === 1 ? 'unit' : 'units'} changed after the consent was recorded. It is not counted until the owners there now are asked and it is recorded again.</Alert>}
      <div className="toolbar">
        <Input type="search" className="search-input" aria-label="Search units" placeholder="Unit or name" value={query} onChange={(e) => setQuery(e.target.value)} />
        <FilterChips<Show> label="Show" value={show} onChange={setShow} options={[
          { value: 'all', label: `All (${rows.length})` }, { value: 'awaited', label: `Awaited (${lists.awaited.length})` }, { value: 'given', label: `Given (${lists.given.length})` }, { value: 'refused', label: `Refused (${lists.refused.length})` },
          ...(lists.changed.length ? [{ value: 'changed' as const, label: `Owner changed (${lists.changed.length})` }] : []),
        ]} />
      </div>
      {canEdit && shown.length > 0 && <div className="mb-3"><CheckboxField label={`Tick all ${shown.length} shown`} checked={allPicked} onChange={() => setPicked((p) => (allPicked ? p.filter((id) => !shown.some((r) => r.id === id)) : [...new Set([...p, ...shown.map((r) => r.id)])]))} /></div>}
      <Card flush>
        <Table stack>
          <thead><tr><th>Unit</th><th>Member</th><th>Vote</th><th>Written consent</th><th>Papers</th></tr></thead>
          <tbody>
            {shown.length === 0 && <EmptyRow colSpan={5}>No units match</EmptyRow>}
            {shown.map((r) => (
              <tr key={r.id}>
                <Td label="Unit" lead>{canEdit ? <CheckboxField label={r.unitNumber} checked={picked.includes(r.id)} onChange={() => togglePicked(r.id)} /> : r.unitNumber}</Td>
                <Td label="Member">{r.member || '—'}</Td>
                <Td label="Vote">{r.vote ? <><StatusBadge kind="redevVote" status={r.vote} />{r.votedOn && <div className="text-xs text-muted">{formatDate(r.votedOn)}</div>}</> : 'Not recorded'}</Td>
                <Td label="Written consent"><StatusBadge kind="redevConsent" status={r.consent} />{r.consentOn && <div className="text-xs text-muted">{formatDate(r.consentOn)}</div>}{r.changedOwner && <div className="text-xs text-danger">Owner changed since</div>}{r.note && <div className="text-xs text-muted">{r.note}</div>}</Td>
                <Td label="Papers"><Link href={`/redevelopment/consent/${r.id}`} aria-label={`Papers of ${r.unitNumber}`}>{r.papers ? `${r.papers} on file` : 'Open'}</Link></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      {dialog === 'record' && <RecordConsent units={forPicked} onDone={() => setPicked([])} onClose={() => setDialog(null)} />}
      {dialog === 'percent' && <FormModal title="Percent needed" size="sm" url="/api/redev-consents" method="PUT" initial={{ percent: String(percent) }} onClose={() => setDialog(null)} intro="The order asks for 51% of all members. Set a higher figure if your bye-laws or lawyer ask for it." fields={[{ key: 'percent', label: 'Percent of all members', type: 'number', required: true }]} />}
    </>
  )
}
