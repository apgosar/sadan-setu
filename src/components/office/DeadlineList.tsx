'use client'

import { ListPlus, Paperclip, Pencil, Plus, Trash2, Undo2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Button, Card, CheckboxField, EmptyRow, EmptyState, FilterChips, Modal, PageHeader, StatCard, StatusBadge, Table, Td, TextField, useConfirm, useToast } from '@/components/ui'
import FormModal, { type FormField } from '@/components/forms/FormModal'
import AttachedDocuments from '@/components/records/AttachedDocuments'
import type { DocumentRow } from '@/components/records/DocumentList'
import { isoDay } from '@/lib/billing/periods'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { formatDate } from '@/lib/format'

interface Row { id: string; title: string; basis: string | null; dueDate: string; repeatMonths: number | null; remindDays: number; status: 'OVERDUE' | 'SOON' | 'LATER' | 'DONE'; doneOn: string | null; doneNote: string | null; documents: DocumentRow[] }
interface Standard { key: string; title: string; basis: string; ask: string | null; dueDate: string }
type Show = 'open' | 'done'

const REPEATS = [
  { value: '', label: 'Once only' }, { value: '1', label: 'Every month' }, { value: '3', label: 'Every 3 months' }, { value: '6', label: 'Every 6 months' }, { value: '12', label: 'Every year' }, { value: '24', label: 'Every 2 years' }, { value: '36', label: 'Every 3 years' }, { value: '60', label: 'Every 5 years' },
]
const repeatLabel = (m: number | null) => (m ? REPEATS.find((r) => r.value === String(m))?.label ?? `Every ${m} months` : 'Once')
const repeatOptions = (m?: number | null) => (m && !REPEATS.some((r) => r.value === String(m)) ? [...REPEATS, { value: String(m), label: repeatLabel(m) }] : REPEATS)
const fields = (m?: number | null): FormField[] => [
  { key: 'title', label: 'What has to be done', required: true }, { key: 'dueDate', label: 'By', type: 'date', required: true, half: true }, { key: 'repeatMonths', label: 'Comes again', type: 'select', options: repeatOptions(m), half: true },
  { key: 'remindDays', label: 'Show as due soon (days before)', type: 'number', half: true }, { key: 'basis', label: 'Rule or note', type: 'textarea', rows: 2 },
]
const DONE_FIELDS: FormField[] = [{ key: 'doneOn', label: 'Done on', type: 'date', required: true, half: true }, { key: 'doneNote', label: 'Note', placeholder: 'Acknowledgement no., who did it', type: 'textarea', rows: 2 }]

export default function DeadlineList({ rows, standard, canEdit }: { rows: Row[]; standard: Standard[]; canEdit: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()
  const [show, setShow] = useState<Show>('open')
  const [dialog, setDialog] = useState<{ kind: 'edit' | 'done' | 'papers'; id: string } | 'new' | 'standard' | null>(null)
  const current = dialog && typeof dialog === 'object' ? rows.find((r) => r.id === dialog.id) ?? null : null
  const kind = dialog && typeof dialog === 'object' ? dialog.kind : dialog
  const open = rows.filter((r) => r.status !== 'DONE')
  const shown = show === 'open' ? open : rows.filter((r) => r.status === 'DONE')
  const close = () => setDialog(null)

  async function act(run: () => Promise<unknown>, message: string) {
    try { await run(); toast.success(message); router.refresh() } catch (err) { toast.error(errorMessage(err)) }
  }
  async function remove(r: Row) {
    if (await confirm({ title: 'Delete deadline?', message: `${r.title} will be taken off the list.`, confirmLabel: 'Delete', danger: true })) await act(() => fetchJson(`/api/deadlines/${r.id}`, { method: 'DELETE' }), 'Deleted')
  }

  return (
    <>
      <PageHeader subtitle="Audits, returns, inspections and renewals, with the date each is due"
        actions={canEdit ? (
          <>
            {standard.length > 0 && <Button onClick={() => setDialog('standard')}><ListPlus /> Standard list</Button>}
            <Button variant="primary" onClick={() => setDialog('new')}><Plus /> Add deadline</Button>
          </>
        ) : undefined} />
      {rows.length === 0 ? (
        <Card>
          <EmptyState title="No deadlines yet">
            <p className="mb-4">Start from the standard list for Maharashtra societies: audit, annual general meeting, returns, fire safety, lift and insurance. You choose which apply and can change every date.</p>
            {canEdit && <Button variant="primary" onClick={() => setDialog('standard')}>Choose from the standard list</Button>}
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="grid grid-tiles gap-4 mb-4">
            <StatCard label="Overdue" value={open.filter((r) => r.status === 'OVERDUE').length} tone={open.some((r) => r.status === 'OVERDUE') ? 'warning' : undefined} />
            <StatCard label="Due soon" value={open.filter((r) => r.status === 'SOON').length} />
            <StatCard label="Next" value={open[0] ? formatDate(open[0].dueDate) : '—'} note={open[0]?.title} />
          </div>
          <div className="toolbar"><FilterChips<Show> label="Show" value={show} onChange={setShow} options={[{ value: 'open', label: `To do (${open.length})` }, { value: 'done', label: 'Done' }]} /></div>
          <Card flush>
            <Table stack="tablet">
              <thead><tr><th>What</th><th>{show === 'open' ? 'Due' : 'Was due'}</th><th>Repeats</th><th>Status</th><th /></tr></thead>
              <tbody>
                {shown.length === 0 && <EmptyRow colSpan={5}>{show === 'open' ? 'Nothing left to do' : 'Nothing done yet'}</EmptyRow>}
                {shown.map((r) => (
                  <tr key={r.id}>
                    <Td lead><div className="font-semibold">{r.title}</div>{r.basis && <div className="text-xs text-muted">{r.basis}</div>}</Td>
                    <Td label={show === 'open' ? 'Due' : 'Was due'}>{formatDate(r.dueDate)}</Td>
                    <Td label="Repeats">{repeatLabel(r.repeatMonths)}</Td>
                    <Td label="Status"><StatusBadge kind="deadline" status={r.status} />{r.doneOn && <div className="text-xs text-muted">{formatDate(r.doneOn)}{r.doneNote && ` · ${r.doneNote}`}</div>}</Td>
                    <Td label="">
                      <span className="flex gap-1 wrap justify-end">
                        {canEdit && !r.doneOn && <Button size="sm" onClick={() => setDialog({ kind: 'done', id: r.id })}>Mark done</Button>}
                        <Button size="sm" variant="ghost" icon aria-label={`Papers of ${r.title}`} title="Papers" onClick={() => setDialog({ kind: 'papers', id: r.id })}><Paperclip />{r.documents.length > 0 && r.documents.length}</Button>
                        {canEdit && !r.doneOn && <Button size="sm" variant="ghost" icon aria-label={`Change ${r.title}`} onClick={() => setDialog({ kind: 'edit', id: r.id })}><Pencil /></Button>}
                        {canEdit && !r.doneOn && <Button size="sm" variant="ghost" icon aria-label={`Delete ${r.title}`} onClick={() => remove(r)}><Trash2 /></Button>}
                        {canEdit && r.doneOn && <Button size="sm" variant="ghost" onClick={() => act(() => fetchJson(`/api/deadlines/${r.id}`, jsonRequest('PATCH', { action: 'undo' })), 'Back on the list')}><Undo2 /> Undo</Button>}
                      </span>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </>
      )}
      {kind === 'new' && <FormModal title="Add deadline" fields={fields()} initial={{ remindDays: '30' }} url="/api/deadlines" done="Added" onClose={close} />}
      {kind === 'standard' && <StandardList items={standard} onClose={close} />}
      {current && kind === 'edit' && <FormModal title="Change deadline" fields={fields(current.repeatMonths)} initial={{ title: current.title, basis: current.basis ?? '', dueDate: current.dueDate, repeatMonths: String(current.repeatMonths ?? ''), remindDays: String(current.remindDays) }} url={`/api/deadlines/${current.id}`} method="PUT" onClose={close} />}
      {current && kind === 'done' && <FormModal title="Mark done" subtitle={current.title} intro={current.repeatMonths ? `The next one (${repeatLabel(current.repeatMonths).toLowerCase()}) is added by itself.` : undefined} fields={DONE_FIELDS} initial={{ doneOn: isoDay(new Date()) }} extra={{ action: 'done' }} method="PATCH" url={`/api/deadlines/${current.id}`} submitLabel="Mark done" done="Done" onClose={close} />}
      {current && kind === 'papers' && (
        <Modal title={current.title} subtitle={`Due ${formatDate(current.dueDate)}`} onClose={close} footer={<Button onClick={close}>Close</Button>}>
          <AttachedDocuments on="deadline" id={current.id} title="Papers" kinds={['FILING_PROOF', 'OTHER']} empty="Upload the acknowledgement, certificate or policy" documents={current.documents} canEdit={canEdit} />
        </Modal>
      )}
    </>
  )
}

function StandardList({ items, onClose }: { items: Standard[]; onClose: () => void }) {
  const router = useRouter()
  const toast = useToast()
  const [picked, setPicked] = useState(() => new Set(items.filter((i) => i.dueDate).map((i) => i.key)))
  const [dates, setDates] = useState<Record<string, string>>(() => Object.fromEntries(items.map((i) => [i.key, i.dueDate])))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  async function submit(ev: FormEvent) {
    ev.preventDefault()
    setSaving(true); setError('')
    try {
      const { data } = await fetchJson<{ data: { added: number } }>('/api/deadlines/standard', jsonRequest('POST', { items: [...picked].map((key) => ({ key, dueDate: dates[key] })) }))
      toast.success(`${data.added} added`)
      router.refresh()
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }
  const toggle = (key: string) => setPicked((old) => { const next = new Set(old); if (!next.delete(key)) next.add(key); return next })
  return (
    <Modal title="Standard list" subtitle="Tick what applies to your society" size="lg" onClose={onClose} dismissible={!saving}
      footer={<><Button onClick={onClose} disabled={saving}>Cancel</Button><Button type="submit" form="standard-deadlines" variant="primary" loading={saving} disabled={picked.size === 0}>Add {picked.size}</Button></>}>
      <form id="standard-deadlines" onSubmit={submit}>
        {error && <Alert variant="danger" className="mb-3">{error}</Alert>}
        <Alert variant="info" className="mb-4">These are the usual dates under the Maharashtra rules. Check them once with your auditor or lawyer, as rules and orders change.</Alert>
        {items.map((i) => (
          <div key={i.key} className="pick-row">
            <CheckboxField label={i.title} hint={i.basis} checked={picked.has(i.key)} onChange={() => toggle(i.key)} />
            {picked.has(i.key) && <TextField label={i.ask ?? 'Next due'} type="date" required value={dates[i.key]} onChange={(e) => setDates((o) => ({ ...o, [i.key]: e.target.value }))} />}
          </div>
        ))}
      </form>
    </Modal>
  )
}
