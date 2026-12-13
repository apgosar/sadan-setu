'use client'

import { Paperclip, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Button, Card, CardHeader, EmptyState, useConfirm, useToast } from '@/components/ui'
import { errorMessage, fetchJson } from '@/lib/client/api'
import { formatDate, formatRupees } from '@/lib/format'
import { formatPhone } from '@/lib/phone'
import { RECORD_KINDS, type FieldDef, type RecordKindName } from '@/lib/record-kinds'
import DocumentList, { type DocumentRow } from './DocumentList'
import RecordForm, { type SlotOption } from './RecordForm'
import UploadDocumentModal, { type AttachTarget } from './UploadDocumentModal'

interface Props {
  kind: RecordKindName
  unitId: string
  records: Record<string, unknown>[]
  slots: SlotOption[]
  canEdit: boolean
  /** Extra things shown on a record's card (a status badge, a Transfer button) */
  extra?: (record: Record<string, unknown>) => ReactNode
  /** A short line under the heading */
  note?: ReactNode
  /** The unit's documents; each card shows the ones attached to its record */
  documents?: DocumentRow[]
}

/** How one field's stored value reads on a card. */
export function displayValue(f: FieldDef, v: unknown, slots: SlotOption[]): ReactNode {
  if (v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) return null
  switch (f.type) {
    case 'date': return formatDate(v as string)
    case 'money': return formatRupees((v as number) / 100)
    case 'checkbox': return v ? 'Yes' : 'No'
    case 'phone': return formatPhone(v as string)
    case 'names': return (v as string[]).join(', ')
    case 'select': return f.options?.find((o) => o.value === v)?.label ?? String(v)
    case 'slot': return slots.find((s) => s.id === v)?.code ?? '—'
    default: return String(v)
  }
}

const capital = (s: string) => s[0].toUpperCase() + s.slice(1)

/** The heading of a record's card: "MH01AB1234", "Builder → Mr Shah". */
export function recordHeading(kind: RecordKindName, r: Record<string, unknown>, slots: SlotOption[]) {
  return (RECORD_KINDS[kind].fields as readonly FieldDef[]).filter((f) => f.title).map((f) => displayValue(f, r[f.key], slots)).filter(Boolean).join(' → ')
}

/** What a document attached to this record is attached to: "Share certificate no. 12", "Chain agreement 2: Builder → Mr Shah". */
export function attachTarget(kind: RecordKindName, r: Record<string, unknown>, slots: SlotOption[]): AttachTarget {
  const def = RECORD_KINDS[kind]
  const heading = recordHeading(kind, r, slots)
  const label = kind === 'chain' ? `${capital(def.singular)} ${r.sequence}: ${heading}` : kind === 'certificate' ? `Share certificate no. ${heading}` : `${capital(def.singular)}: ${heading}`
  return { entityType: kind, entityId: String(r.id), label, kinds: def.documents }
}

/** One kind of unit record as a list of cards, with add, edit and delete. Fields and labels come from lib/record-kinds.ts. */
export default function RecordSection({ kind, unitId, records, slots, canEdit, extra, note, documents = [] }: Props) {
  const def = RECORD_KINDS[kind]
  const fields = def.fields as readonly FieldDef[]
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()
  const [editing, setEditing] = useState<Record<string, unknown> | null | 'new'>(null)
  const [attaching, setAttaching] = useState<AttachTarget | null>(null)

  async function remove(record: Record<string, unknown>) {
    const ok = await confirm({ title: `Delete ${def.singular}?`, message: 'It is removed from the unit\'s records; its scanned documents stay under Documents. The audit log keeps a copy.', confirmLabel: 'Delete', danger: true })
    if (!ok) return
    try {
      await fetchJson(`/api/records/${kind}/${record.id}`, { method: 'DELETE' })
      toast.success('Deleted')
      router.refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  const detailFields = fields.filter((f) => !f.title && f.type !== 'textarea')
  const noteField = fields.find((f) => f.type === 'textarea')

  return (
    <Card className="p-5 mb-4">
      <CardHeader title={def.plural} actions={canEdit ? <Button size="sm" onClick={() => setEditing('new')}><Plus /> Add</Button> : undefined} />
      {note && <p className="text-sm text-muted mb-3">{note}</p>}
      {records.length === 0 ? (
        <EmptyState dashed>No {def.plural.toLowerCase()} recorded</EmptyState>
      ) : (
        <div className="record-list">
          {records.map((r) => (
            <div key={String(r.id)} className="record-card">
              <div className="record-card-head">
                <div className="record-card-title">{recordHeading(kind, r, slots)}</div>
                {canEdit && (
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" icon aria-label="Edit" onClick={() => setEditing(r)}><Pencil /></Button>
                    <Button size="sm" variant="ghost" icon aria-label="Delete" onClick={() => remove(r)}><Trash2 /></Button>
                  </div>
                )}
              </div>
              <dl className="record-card-fields">
                {detailFields.map((f) => {
                  const shown = displayValue(f, r[f.key], slots)
                  if (shown === null || (f.type === 'checkbox' && !r[f.key] && f.key !== 'policeVerified' && f.key !== 'hasCopy')) return null
                  return <div key={f.key}><dt>{f.label}</dt><dd>{shown}</dd></div>
                })}
              </dl>
              {noteField && r[noteField.key] ? <p className="text-sm text-secondary mt-2">{String(r[noteField.key])}</p> : null}
              {extra?.(r)}
              <RecordDocuments
                documents={documents.filter((d) => d.entityType === kind && d.entityId === r.id)}
                canEdit={canEdit}
                onAttach={() => setAttaching(attachTarget(kind, r, slots))}
              />
            </div>
          ))}
        </div>
      )}
      {editing && (
        <RecordForm kind={kind} unitId={unitId} record={editing === 'new' ? null : editing} slots={slots} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); router.refresh() }} />
      )}
      {attaching && <UploadDocumentModal unitId={unitId} target={attaching} onClose={() => setAttaching(null)} />}
    </Card>
  )
}

/** The scans attached to one record, at the foot of its card, with the button to attach another. */
function RecordDocuments({ documents, canEdit, onAttach }: { documents: DocumentRow[]; canEdit: boolean; onAttach: () => void }) {
  if (documents.length === 0 && !canEdit) return null
  return (
    <div className="record-docs">
      {documents.length > 0 ? <DocumentList documents={documents} canEdit={canEdit} compact /> : <p className="text-xs text-muted">No copy uploaded yet</p>}
      {canEdit && <Button size="sm" variant="ghost" onClick={onAttach}><Paperclip /> {documents.length > 0 ? 'Attach another' : 'Attach scan'}</Button>}
    </div>
  )
}
