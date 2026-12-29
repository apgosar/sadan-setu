'use client'

import { Plus } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import FormModal, { type FormField } from '@/components/forms/FormModal'
import { Alert, Button, Card, EmptyState, PageHeader, StatusBadge, Table, Td } from '@/components/ui'
import { formatDate } from '@/lib/format'

export const NOTICE_FIELDS: FormField[] = [
  { key: 'title', label: 'Title', required: true, placeholder: 'Water supply off on Sunday' },
  { key: 'body', label: 'Notice', type: 'textarea', rows: 8, required: true },
  { key: 'showUntil', label: 'Show until', type: 'date', hint: 'Last day members see it. Leave empty to keep it up' },
]

interface Row { id: string; title: string; status: string; date: string; showUntil: string | null }

export default function NoticeList({ notices, canEdit, memberLogin }: { notices: Row[]; canEdit: boolean; memberLogin: boolean }) {
  const router = useRouter()
  const [adding, setAdding] = useState(false)
  return (
    <>
      <PageHeader subtitle="Told to members on their own page, and on WhatsApp when you choose" actions={canEdit ? <Button variant="primary" onClick={() => setAdding(true)}><Plus /> New notice</Button> : undefined} />
      {!memberLogin && <div className="mb-4"><Alert variant="info">Members cannot sign in yet, so notices reach them only on WhatsApp. The Chairman or Secretary can turn on members&apos; sign-in under Society Setup.</Alert></div>}
      <Card flush>
        {notices.length === 0 ? <EmptyState title="No notices yet"><p>Write one, check it, then publish it to members.</p></EmptyState> : (
          <Table stack>
            <thead><tr><th>Title</th><th>Date</th><th>Shown until</th><th>Status</th></tr></thead>
            <tbody>{notices.map((n) => (
              <tr key={n.id}>
                <Td label="Title" lead><Link href={`/notices/${n.id}`}>{n.title}</Link></Td><Td label="Date">{formatDate(n.date)}</Td>
                <Td label="Shown until">{n.showUntil ? formatDate(n.showUntil) : '—'}</Td><Td label="Status"><StatusBadge kind="notice" status={n.status} /></Td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
      {adding && <FormModal title="New notice" size="lg" url="/api/notices" submitLabel="Save draft" done="Draft saved" fields={NOTICE_FIELDS} onDone={(d) => router.push(`/notices/${(d as { id: string }).id}`)} onClose={() => setAdding(false)} />}
    </>
  )
}
