'use client'

import { Plus } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Button, Card, EmptyRow, FilterChips, Input, PageHeader, StatusBadge, Table, Td } from '@/components/ui'
import FormModal from '@/components/forms/FormModal'
import { formatDate } from '@/lib/format'
import { LETTER_KINDS } from '@/lib/office/letter-templates'

interface Row { id: string; number: string | null; kind: string; date: string; to: string; subject: string; unit: string | null; status: string }
type Show = 'all' | 'DRAFT' | 'ISSUED'

export default function LetterList({ letters, units, forUnit, canEdit }: { letters: Row[]; units: { value: string; label: string }[]; forUnit: string | null; canEdit: boolean }) {
  const router = useRouter()
  const [show, setShow] = useState<Show>('all')
  const [query, setQuery] = useState('')
  const [writing, setWriting] = useState(canEdit && !!forUnit)
  const q = query.trim().toLowerCase()
  const shown = letters.filter((l) => (show === 'all' || l.status === show) && (!q || [l.number ?? '', l.kind, l.to, l.subject, l.unit ?? ''].some((v) => v.toLowerCase().includes(q))))
  const drafts = letters.filter((l) => l.status === 'DRAFT').length
  return (
    <>
      <PageHeader subtitle="NOCs, certificates and notices, filled in from the unit's records" actions={canEdit ? <Button variant="primary" onClick={() => setWriting(true)}><Plus /> Write a letter</Button> : undefined} />
      <div className="toolbar">
        <Input type="search" className="search-input" aria-label="Search letters" placeholder="Number, unit or subject" value={query} onChange={(e) => setQuery(e.target.value)} />
        <FilterChips<Show> label="Show" value={show} onChange={setShow} options={[{ value: 'all', label: 'All' }, { value: 'DRAFT', label: `Drafts (${drafts})` }, { value: 'ISSUED', label: 'Issued' }]} />
      </div>
      <Card flush>
        <Table stack>
          <thead><tr><th>Number</th><th>Date</th><th>Letter</th><th>Unit</th><th>To</th><th>Status</th></tr></thead>
          <tbody>
            {shown.length === 0 && <EmptyRow colSpan={6}>{letters.length ? 'No letter matches' : 'No letters yet'}</EmptyRow>}
            {shown.map((l) => (
              <tr key={l.id}>
                <Td lead><Link href={`/letters/${l.id}`}>{l.number ?? 'Draft'}</Link></Td>
                <Td label="Date">{formatDate(l.date)}</Td>
                <Td label="Letter">{l.kind}{l.subject && <div className="text-xs text-muted">{l.subject}</div>}</Td>
                <Td label="Unit">{l.unit ?? '—'}</Td>
                <Td label="To">{l.to || '—'}</Td>
                <Td label="Status"><StatusBadge kind="letter" status={l.status} /></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      {writing && (
        <FormModal title="Write a letter" intro="The letter is filled in from the unit's records. You can change the wording before it is issued." url="/api/letters" submitLabel="Write" done="Draft ready"
          fields={[{ key: 'kind', label: 'Letter', type: 'select', required: true, options: LETTER_KINDS.map((k) => ({ value: k.value, label: k.label })) }, { key: 'unitId', label: 'Unit', type: 'select', options: units }]}
          initial={{ unitId: forUnit ?? '' }} onDone={(d) => router.push(`/letters/${d.id}`)} onClose={() => setWriting(false)} />
      )}
    </>
  )
}
