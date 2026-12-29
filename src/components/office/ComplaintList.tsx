'use client'

import { Plus } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import FormModal from '@/components/forms/FormModal'
import { Button, Card, EmptyState, FilterChips, PageHeader, StatusBadge, Table, Td } from '@/components/ui'
import { formatDate } from '@/lib/format'
import { COMPLAINT_KINDS } from '@/lib/status'

interface Row { id: string; number: string; unit: string; kind: string; subject: string; status: string; open: boolean; date: string; by: string }

export default function ComplaintList({ complaints, units, canEdit }: { complaints: Row[]; units: { value: string; label: string }[]; canEdit: boolean }) {
  const router = useRouter()
  const [show, setShow] = useState<'open' | 'all'>('open')
  const [adding, setAdding] = useState(false)
  const open = complaints.filter((c) => c.open)
  const shown = show === 'open' ? open : complaints
  return (
    <>
      <PageHeader subtitle="What members asked the society to look into" actions={canEdit ? <Button variant="primary" onClick={() => setAdding(true)}><Plus /> Add complaint</Button> : undefined} />
      <div className="toolbar"><FilterChips<'open' | 'all'> label="Show" value={show} onChange={setShow} options={[{ value: 'open', label: `Open (${open.length})` }, { value: 'all', label: `All (${complaints.length})` }]} /></div>
      <Card flush>
        {shown.length === 0 ? <EmptyState title={complaints.length ? 'No open complaints' : 'No complaints yet'}><p>Members raise them on their own page. You can also write down one that came by phone or in person.</p></EmptyState> : (
          <Table stack>
            <thead><tr><th>Complaint</th><th>Unit</th><th>About</th><th>Raised</th><th>Status</th></tr></thead>
            <tbody>{shown.map((c) => (
              <tr key={c.id}>
                <Td label="Complaint" lead><Link href={`/complaints/${c.id}`}>{c.subject}</Link><div className="text-xs text-muted">{c.number}</div></Td>
                <Td label="Unit">{c.unit}</Td><Td label="About">{c.kind}</Td><Td label="Raised">{formatDate(c.date)}<div className="text-xs text-muted">{c.by}</div></Td>
                <Td label="Status"><StatusBadge kind="complaint" status={c.status} /></Td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
      {adding && (
        <FormModal title="Add complaint" url="/api/complaints" done="Complaint added" onDone={(d) => router.push(`/complaints/${(d as { id: string }).id}`)} onClose={() => setAdding(false)}
          fields={[{ key: 'unitId', label: 'Unit', type: 'select', required: true, half: true, options: units }, { key: 'category', label: 'About', type: 'select', required: true, half: true, options: COMPLAINT_KINDS.map((k) => ({ value: k.value, label: k.label })) },
            { key: 'subject', label: 'In a few words', required: true, placeholder: 'Water leaking from the ceiling' }, { key: 'details', label: 'Details', type: 'textarea', rows: 4 }]} />
      )}
    </>
  )
}
