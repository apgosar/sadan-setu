'use client'

import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Button, CheckboxField, Modal, SelectField, TextareaField, TextField, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'

export interface FormField {
  key: string
  label: string
  type?: 'text' | 'textarea' | 'date' | 'time' | 'number' | 'select' | 'checkbox'
  options?: readonly { value: string; label: string }[]
  required?: boolean
  hint?: ReactNode
  placeholder?: string
  /** Two of these share a line on a wide screen */
  half?: boolean
  rows?: number
}
export type FormValues = Record<string, string | boolean>

/**
 * A small form in a dialog, from a list of fields: sends the values as JSON, shows what the server says is wrong, and
 * refreshes the page. For everything that needs no live working-out of its own. `extra` is sent along; `onDone` gets
 * the answer (to open the new record).
 */
export default function FormModal({ title, subtitle, intro, fields, initial = {}, extra, url, method = 'POST', submitLabel = 'Save', done = 'Saved', danger, size, onDone, onClose }: {
  title: string; subtitle?: string; intro?: ReactNode; fields: readonly FormField[]; initial?: FormValues; extra?: Record<string, unknown>
  url: string; method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE'; submitLabel?: string; done?: string; danger?: boolean; size?: 'sm' | 'lg'
  onDone?: (data: { id: string }) => void; onClose: () => void
}) {
  const router = useRouter()
  const toast = useToast()
  const formId = useId()
  const [values, setValues] = useState<FormValues>(() => Object.fromEntries(fields.map((f) => [f.key, initial[f.key] ?? (f.type === 'checkbox' ? false : '')])))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const set = (key: string, v: string | boolean) => setValues((old) => ({ ...old, [key]: v }))

  async function submit(ev: FormEvent) {
    ev.preventDefault()
    setSaving(true); setError('')
    try {
      const res = await fetchJson<{ data?: { id: string } }>(url, jsonRequest(method, { ...values, ...extra }))
      toast.success(done)
      router.refresh()
      if (onDone && res.data) onDone(res.data)
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={title} subtitle={subtitle} onClose={onClose} dismissible={!saving} size={size}
      footer={<><Button onClick={onClose} disabled={saving}>Cancel</Button><Button type="submit" form={formId} variant={danger ? 'danger' : 'primary'} loading={saving}>{submitLabel}</Button></>}>
      <form id={formId} onSubmit={submit} className="form-grid">
        {error && <div className="form-span-all"><Alert variant="danger">{error}</Alert></div>}
        {intro && <div className="form-span-all text-sm text-muted">{intro}</div>}
        {fields.map((f) => {
          const common = { label: f.label, hint: f.hint, required: f.required, wrapperClassName: f.half ? undefined : 'form-span-all', placeholder: f.placeholder }
          const v = values[f.key]
          if (f.type === 'checkbox') return <div key={f.key} className="form-span-all"><CheckboxField label={f.label} hint={f.hint} checked={!!v} onChange={(e) => set(f.key, e.target.checked)} /></div>
          if (f.type === 'textarea') return <TextareaField key={f.key} {...common} rows={f.rows ?? 3} value={String(v)} onChange={(e) => set(f.key, e.target.value)} />
          if (f.type === 'select') {
            return (
              <SelectField key={f.key} {...common} value={String(v)} onChange={(e) => set(f.key, e.target.value)}>
                {!f.options?.some((o) => o.value === '') && (!f.required || !v) && <option value="">{f.required ? 'Choose' : '—'}</option>}
                {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </SelectField>
            )
          }
          return <TextField key={f.key} {...common} type={f.type ?? 'text'} {...(f.type === 'number' ? { inputMode: 'decimal' as const, step: 'any' } : {})} value={String(v)} onChange={(e) => set(f.key, e.target.value)} />
        })}
      </form>
    </Modal>
  )
}
