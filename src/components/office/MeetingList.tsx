'use client'

import { Plus } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Button, Card, EmptyRow, PageHeader, StatusBadge, Table, Td } from '@/components/ui'
import FormModal from '@/components/forms/FormModal'
import { formatDate } from '@/lib/format'
import { MEETING_FIELDS } from './meeting-fields'

interface Row { id: string; title: string; date: string; startTime: string; venue: string; status: string; items: number }

export default function MeetingList({ meetings, canEdit }: { meetings: Row[]; canEdit: boolean }) {
  const router = useRouter()
  const [adding, setAdding] = useState(false)
  return (
    <>
      <PageHeader subtitle="General body and committee meetings: notice, agenda, attendance and minutes" actions={canEdit ? <Button variant="primary" onClick={() => setAdding(true)}><Plus /> Plan a meeting</Button> : undefined} />
      <Card flush>
        <Table stack>
          <thead><tr><th>Meeting</th><th>Date</th><th>Where</th><th>Agenda</th><th>Status</th></tr></thead>
          <tbody>
            {meetings.length === 0 && <EmptyRow colSpan={5}>No meetings yet</EmptyRow>}
            {meetings.map((m) => (
              <tr key={m.id}>
                <Td lead><Link href={`/meetings/${m.id}`}>{m.title}</Link></Td>
                <Td label="Date">{formatDate(m.date)}, {m.startTime}</Td>
                <Td label="Where">{m.venue}</Td>
                <Td label="Agenda">{m.items} {m.items === 1 ? 'matter' : 'matters'}</Td>
                <Td label="Status"><StatusBadge kind="meeting" status={m.status} /></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      {adding && (
        <FormModal title="Plan a meeting" size="lg" url="/api/meetings" submitLabel="Plan meeting" done="Meeting planned" fields={[...MEETING_FIELDS, { key: 'standardAgenda', label: 'Start with the usual agenda', type: 'checkbox' }]}
          initial={{ standardAgenda: true, startTime: '18:30' }} onDone={(d) => router.push(`/meetings/${d.id}`)} onClose={() => setAdding(false)} />
      )}
    </>
  )
}
