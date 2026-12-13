'use client'

import { useState, type FormEvent } from 'react'
import { Alert, Button, CheckboxField, Modal, PhoneField, SelectField, TextareaField, TextField, cn, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { RECORD_KINDS, toFormValues, type FieldDef, type RecordKindName } from '@/lib/record-kinds'

export interface SlotOption { id: string; code: string; location: string | null }

interface Props {
  kind: RecordKindName
  unitId: string
  /** The record to change, or null to add one */
  record: Record<string, unknown> | null
  slots: SlotOption[]
  onClose: () => void
  onSaved: () => void
}

/** The add / edit dialog of one kind of unit record, built from its field list in lib/record-kinds.ts. */
export default function RecordForm({ kind, unitId, record, slots, onClose, onSaved }: Props) {
  const def = RECORD_KINDS[kind]
  const toast = useToast()
  const [values, setValues] = useState(() => toFormValues(kind, record))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const set = (key: string, v: string | boolean) => setValues((old) => ({ ...old, [key]: v }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true); setError('')
    try {
      if (record) await fetchJson(`/api/records/${kind}/${record.id}`, jsonRequest('PUT', values))
      else await fetchJson(`/api/units/${unitId}/records/${kind}`, jsonRequest('POST', values))
      toast.success(record ? 'Saved' : `${def.singular[0].toUpperCase()}${def.singular.slice(1)} added`)
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const field = (f: FieldDef) => {
    const v = values[f.key]
    const common = { key: f.key, label: f.label, hint: f.hint, required: f.required, wrapperClassName: cn(!f.half && 'form-span-all') }
    switch (f.type) {
      case 'checkbox':
        return <div key={f.key} className="form-span-all"><CheckboxField label={f.label} hint={f.hint} checked={!!v} onChange={(e) => set(f.key, e.target.checked)} /></div>
      case 'textarea':
        return <TextareaField {...common} rows={3} value={String(v)} onChange={(e) => set(f.key, e.target.value)} />
      case 'names':
        return <TextareaField {...common} rows={3} value={String(v)} onChange={(e) => set(f.key, e.target.value)} />
      case 'select':
        return (
          <SelectField {...common} value={String(v)} onChange={(e) => set(f.key, e.target.value)}>
            {!f.required && <option value="">—</option>}
            {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </SelectField>
        )
      case 'slot':
        return (
          <SelectField {...common} value={String(v)} onChange={(e) => set(f.key, e.target.value)}>
            <option value="">{f.required ? 'Choose a slot' : 'None'}</option>
            {slots.map((s) => <option key={s.id} value={s.id}>{s.code}{s.location ? ` · ${s.location}` : ''}</option>)}
          </SelectField>
        )
      case 'phone':
        return <PhoneField {...common} value={String(v)} onValueChange={(nv) => set(f.key, nv)} />
      case 'date':
        return <TextField {...common} type="date" value={String(v)} onChange={(e) => set(f.key, e.target.value)} />
      case 'number':
      case 'money':
        return <TextField {...common} type="number" inputMode="decimal" step="any" value={String(v)} onChange={(e) => set(f.key, e.target.value)} />
      default:
        return <TextField {...common} value={String(v)} onChange={(e) => set(f.key, e.target.value)} />
    }
  }

  const fields = def.fields as readonly FieldDef[]
  const noSlots = fields.some((f) => f.type === 'slot' && f.required) && slots.length === 0

  return (
    <Modal
      title={record ? `Edit ${def.singular}` : `Add ${def.singular}`}
      onClose={onClose}
      dismissible={!saving}
      size="lg"
      footer={<><Button onClick={onClose} disabled={saving}>Cancel</Button><Button variant="primary" type="submit" form={`record-${kind}`} loading={saving} disabled={noSlots}>Save</Button></>}
    >
      <form id={`record-${kind}`} onSubmit={submit} className="form-grid">
        {error && <div className="form-span-all"><Alert variant="danger">{error}</Alert></div>}
        {noSlots && <div className="form-span-all"><Alert variant="warning">Add the society&apos;s parking slots on the Parking page first</Alert></div>}
        {fields.map(field)}
      </form>
    </Modal>
  )
}
