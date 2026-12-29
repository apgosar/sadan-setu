'use client'

import { Pencil, Send, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import FormModal from '@/components/forms/FormModal'
import { Button, useConfirm, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { NOTICE_FIELDS } from './NoticeList'

/** Change, publish or delete a draft; withdraw a published notice. */
export default function NoticeActions({ notice, memberLogin }: { notice: { id: string; title: string; body: string; status: string; showUntil: string }; memberLogin: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()
  const [dialog, setDialog] = useState<'edit' | 'publish' | null>(null)
  const url = `/api/notices/${notice.id}`
  async function run(ask: Parameters<typeof confirm>[0], init: RequestInit, done: string, leave = false) {
    if (!(await confirm(ask))) return
    try { await fetchJson(url, init); toast.success(done); if (leave) router.push('/notices'); router.refresh() } catch (err) { toast.error(errorMessage(err)) }
  }
  if (notice.status === 'WITHDRAWN') return null
  if (notice.status === 'PUBLISHED') return <Button size="sm" onClick={() => run({ title: 'Withdraw notice?', message: 'Members will no longer see it.', confirmLabel: 'Withdraw', danger: true }, jsonRequest('PATCH', { action: 'withdraw' }), 'Withdrawn')}>Withdraw</Button>
  return (
    <div className="flex gap-2 wrap">
      <Button size="sm" onClick={() => setDialog('edit')}><Pencil /> Edit</Button>
      <Button size="sm" variant="ghost" onClick={() => run({ title: 'Delete draft?', message: `${notice.title} will be deleted. This cannot be undone.`, confirmLabel: 'Delete', danger: true }, { method: 'DELETE' }, 'Deleted', true)}><Trash2 /> Delete</Button>
      <Button size="sm" variant="primary" onClick={() => setDialog('publish')}><Send /> Publish</Button>
      {dialog === 'edit' && <FormModal title="Edit notice" size="lg" url={url} method="PUT" initial={{ title: notice.title, body: notice.body, showUntil: notice.showUntil }} fields={NOTICE_FIELDS} onClose={() => setDialog(null)} />}
      {dialog === 'publish' && (
        <FormModal title="Publish notice" subtitle={notice.title} url={url} method="PATCH" extra={{ action: 'publish' }} submitLabel="Publish" done="Published" initial={{ whatsapp: !memberLogin }} onClose={() => setDialog(null)}
          intro="After publishing, the notice cannot be changed, only withdrawn."
          fields={[{ key: 'whatsapp', label: 'Also send the title to members on WhatsApp', type: 'checkbox', hint: 'One message to the billing mobile number of each unit' }]} />
      )}
    </div>
  )
}
