'use client'

import { Camera } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useRef, useState, type FormEvent } from 'react'
import DocumentList, { type DocumentRow } from '@/components/records/DocumentList'
import { Button, Card, CardHeader, TextareaField, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { tr, type Lang } from '@/lib/i18n'

/** The member's own message on their complaint; on a finished one it says that it is not solved. */
export function MyReply({ id, lang, open }: { id: string; lang: Lang; open: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  async function send(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await fetchJson(`/api/my/complaints/${id}`, jsonRequest('POST', { text, notSolved: !open }))
      setText(''); toast.success(tr(lang, 'Message sent')); router.refresh()
    } catch (err) { toast.error(errorMessage(err)) } finally { setBusy(false) }
  }
  return (
    <Card className="p-5">
      <form onSubmit={send} className="flex dir-col gap-3">
        <TextareaField label={tr(lang, 'Write a message')} rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} required />
        <div><Button type="submit" variant={open ? 'primary' : 'secondary'} loading={busy}>{tr(lang, open ? 'Send' : 'Not solved')}</Button></div>
      </form>
    </Card>
  )
}

/** Photos of the problem; on a phone the button offers the camera. */
export function MyPhotos({ id, lang, photos, canAdd }: { id: string; lang: Lang; photos: DocumentRow[]; canAdd: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  if (!canAdd && photos.length === 0) return null
  async function upload(file: File | undefined) {
    if (!file) return
    setBusy(true)
    const form = new FormData()
    form.set('file', file)
    try {
      await fetchJson(`/api/my/complaints/${id}/photos`, { method: 'POST', body: form })
      toast.success(tr(lang, 'Photo added')); router.refresh()
    } catch (err) { toast.error(errorMessage(err)) } finally { setBusy(false); if (input.current) input.current.value = '' }
  }
  return (
    <Card className="p-5 mb-4">
      <CardHeader title={tr(lang, 'Photos')} actions={canAdd ? <Button size="sm" loading={busy} onClick={() => input.current?.click()}><Camera /> {tr(lang, 'Add photo')}</Button> : undefined} />
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
      <DocumentList documents={photos} canEdit={false} compact />
    </Card>
  )
}
