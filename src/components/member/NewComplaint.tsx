'use client'

import { Plus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { Alert, Button, Modal, SelectField, TextareaField, TextField, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { tr, trAny, type Lang, type Phrase } from '@/lib/i18n'
import { COMPLAINT_KINDS } from '@/lib/status'

/** The button and form for a member's complaint; it opens by itself when a link asked for it (`kind`). */
export default function NewComplaint({ lang, units, kind, unitId }: { lang: Lang; units: { id: string; unitNumber: string }[]; kind?: string; unitId?: string }) {
  const router = useRouter()
  const toast = useToast()
  const t = (text: Phrase) => tr(lang, text)
  const asked = COMPLAINT_KINDS.some((k) => k.value === kind) ? kind! : ''
  const [open, setOpen] = useState(!!asked)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState({ unitId: units.find((u) => u.id === unitId)?.id ?? units[0].id, category: asked, subject: '', details: '' })
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))
  async function send(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const { data } = await fetchJson('/api/my/complaints', jsonRequest('POST', form))
      toast.success(t('Complaint sent'))
      router.push(`/my/complaints/${data.id}`)
      router.refresh()
    } catch (err) { setError(errorMessage(err)); setBusy(false) }
  }
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}><Plus /> {t('New complaint')}</Button>
      {open && (
        <Modal title={t('New complaint')} onClose={() => setOpen(false)} dismissible={!busy}
          footer={<><Button onClick={() => setOpen(false)} disabled={busy}>{t('Cancel')}</Button><Button variant="primary" type="submit" form="complaint" loading={busy}>{t('Send')}</Button></>}>
          <form id="complaint" onSubmit={send} className="flex dir-col gap-4">
            {error && <Alert variant="danger">{error}</Alert>}
            {units.length > 1 && <SelectField label={t('Unit')} value={form.unitId} onChange={set('unitId')}>{units.map((u) => <option key={u.id} value={u.id}>{u.unitNumber}</option>)}</SelectField>}
            <SelectField label={t('What is it about?')} value={form.category} onChange={set('category')} required>
              <option value="">{t('Choose')}</option>
              {COMPLAINT_KINDS.map((k) => <option key={k.value} value={k.value}>{trAny(lang, k.label)}</option>)}
            </SelectField>
            <TextField label={t('In a few words')} value={form.subject} onChange={set('subject')} maxLength={140} required />
            <TextareaField label={t('More details')} value={form.details} onChange={set('details')} rows={4} maxLength={3000} />
          </form>
        </Modal>
      )}
    </>
  )
}
