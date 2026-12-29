'use client'

import { MessageSquareReply } from 'lucide-react'
import { useState } from 'react'
import FormModal from '@/components/forms/FormModal'
import { Button } from '@/components/ui'
import { COMPLAINT_STATUS } from '@/lib/status'

/** The office answers a complaint, or moves it on; the member reads both on their page. */
export default function ReplyButton({ id, status }: { id: string; status: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}><MessageSquareReply /> Reply or change status</Button>
      {open && (
        <FormModal title="Reply" url={`/api/complaints/${id}`} submitLabel="Save" done="Saved" intro="The member sees this on their page." initial={{ status }} onClose={() => setOpen(false)}
          fields={[{ key: 'text', label: 'Reply', type: 'textarea', rows: 5 }, { key: 'status', label: 'Status', type: 'select', required: true, options: Object.entries(COMPLAINT_STATUS).map(([value, s]) => ({ value, label: s.label })) }]} />
      )}
    </>
  )
}
