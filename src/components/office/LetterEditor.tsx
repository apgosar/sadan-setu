'use client'

import { Ban, FileText, Send, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import { Alert, Button, ButtonLink, Card, PageHeader, TextareaField, TextField, useConfirm, useToast } from '@/components/ui'
import FormModal from '@/components/forms/FormModal'
import { errorMessage, fetchJson, jsonRequest, shareFileFromApi } from '@/lib/client/api'
import { hasBlanks } from '@/lib/office/letter-templates'

interface Letter { id: string; status: string; number: string | null; letterDate: string; toName: string; subject: string; body: string; cancelNote: string | null }

/** A letter: changed freely while it is a draft, fixed once it is issued. */
export default function LetterEditor({ letter, unit, societyName, withStatement, badge, canEdit }: { letter: Letter; unit: { id: string; unitNumber: string } | null; societyName: string; withStatement: boolean; badge: ReactNode; canEdit: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()
  const [v, setV] = useState({ letterDate: letter.letterDate, toName: letter.toName, subject: letter.subject, body: letter.body })
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const draft = letter.status === 'DRAFT'
  const editable = draft && canEdit
  const changed = (Object.keys(v) as (keyof typeof v)[]).some((k) => v[k] !== letter[k])
  const blanks = hasBlanks(v.toName, v.subject, v.body)
  const pdf = `/api/letters/${letter.id}/pdf`
  const set = (key: keyof typeof v) => (e: { target: { value: string } }) => setV((o) => ({ ...o, [key]: e.target.value }))

  async function run(key: string, work: () => Promise<string | void>) {
    setBusy(key); setError('')
    try { const message = await work(); if (message) toast.success(message); router.refresh() } catch (err) { setError(errorMessage(err)) } finally { setBusy(null) }
  }
  const save = () => fetchJson(`/api/letters/${letter.id}`, jsonRequest('PUT', v))
  async function issue() {
    if (!(await confirm({ title: 'Issue this letter?', message: 'It gets its number and can no longer be changed.', confirmLabel: 'Issue' }))) return
    await run('issue', async () => { if (changed) await save(); await fetchJson(`/api/letters/${letter.id}/status`, jsonRequest('POST', { action: 'issue' })); return 'Letter issued' })
  }
  async function remove() {
    if (!(await confirm({ title: 'Delete this draft?', message: 'This cannot be undone.', confirmLabel: 'Delete', danger: true }))) return
    try { await fetchJson(`/api/letters/${letter.id}`, { method: 'DELETE' }); toast.success('Deleted'); router.push('/letters') } catch (err) { setError(errorMessage(err)) }
  }

  return (
    <>
      <PageHeader eyebrow={badge} actions={(
        <>
          {editable && <Button variant="ghost" onClick={remove}><Trash2 /> Delete</Button>}
          {canEdit && letter.status === 'ISSUED' && <Button variant="ghost" onClick={() => setCancelling(true)}><Ban /> Cancel letter</Button>}
          {withStatement && unit && <ButtonLink href={`/api/units/${unit.id}/statement`} target="_blank" rel="noreferrer"><FileText /> Statement of account</ButtonLink>}
          {(!editable || !changed) && <ButtonLink href={pdf} target="_blank" rel="noreferrer"><FileText /> PDF</ButtonLink>}
          {editable && changed && <Button loading={busy === 'save'} onClick={() => run('save', async () => { await save(); return 'Saved' })}>Save draft</Button>}
          {editable && <Button variant="primary" loading={busy === 'issue'} disabled={blanks} onClick={issue}>Issue letter</Button>}
          {letter.status === 'ISSUED' && <Button variant="primary" loading={busy === 'share'} onClick={() => run('share', async () => { await shareFileFromApi(pdf, `${letter.number}.pdf`, letter.subject, `${letter.subject}, from ${societyName}`) })}><Send /> Share</Button>}
        </>
      )} />
      {error && <Alert variant="danger" className="mb-4">{error}</Alert>}
      {letter.cancelNote && <Alert variant="warning" title="Cancelled" className="mb-4">{letter.cancelNote}</Alert>}
      {editable && blanks && <Alert variant="info" className="mb-4">Fill in the blanks (_____) before issuing it</Alert>}
      <Card className="p-5 mb-4">
        <fieldset disabled={!editable} className="plain-fieldset">
          <div className="form-grid">
            <TextField label="Date" type="date" required value={v.letterDate} onChange={set('letterDate')} />
            <TextareaField label="To" required rows={2} value={v.toName} onChange={set('toName')} wrapperClassName="form-span-all" />
            <TextField label="Subject" required value={v.subject} onChange={set('subject')} wrapperClassName="form-span-all" />
            <TextareaField label="Letter" required rows={16} value={v.body} onChange={set('body')} wrapperClassName="form-span-all" hint={editable ? 'The letterhead, number and signature line are added by themselves' : undefined} />
          </div>
        </fieldset>
      </Card>
      {cancelling && <FormModal title="Cancel this letter" size="sm" intro="It stays in the record with its number, marked cancelled." fields={[{ key: 'cancelNote', label: 'Why', required: true }]} extra={{ action: 'cancel' }} url={`/api/letters/${letter.id}/status`} submitLabel="Cancel letter" done="Letter cancelled" danger onClose={() => setCancelling(false)} />}
    </>
  )
}
