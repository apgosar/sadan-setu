'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Card, EmptyRow, FilterChips, Modal, PageHeader, Pagination, Table, Td } from '@/components/ui'
import { formatDateTimeLong } from '@/lib/format'
import { HISTORY_GROUPS, type Change, type HistoryGroup } from '@/lib/history'

interface Row { id: string; at: string; by: string; title: string; about: string; changes: Change[] }

const PREVIEW = 3
const inShort = (c: Change) => `${c.label}: ${c.before && c.after ? `${c.before} → ${c.after}` : c.after ?? c.before}`

/** The society's change history. An entry opens to show each value before and after. */
export default function HistoryList({ rows, show, page, pages }: { rows: Row[]; show: HistoryGroup; page: number; pages: number }) {
  const router = useRouter()
  const [open, setOpen] = useState<Row | null>(null)
  const go = (group: string, p: number) => {
    const params = new URLSearchParams()
    if (group !== 'ALL') params.set('show', group)
    if (p > 1) params.set('page', String(p))
    router.push(params.size ? `/history?${params}` : '/history')
  }

  return (
    <>
      <PageHeader subtitle="Every change is kept here, and nobody can edit or delete an entry" />
      <div className="toolbar">
        <FilterChips<HistoryGroup> label="Show" scroll value={show} onChange={(v) => go(v, 1)} options={HISTORY_GROUPS.map((g) => ({ value: g.value, label: g.label }))} />
      </div>
      <Card flush>
        <Table stack>
          <thead><tr><th>What</th><th>Changed</th><th>By</th><th>When</th></tr></thead>
          <tbody>
            {rows.length === 0 && <EmptyRow colSpan={4}>No changes recorded yet</EmptyRow>}
            {rows.map((r) => (
              <tr key={r.id} className="row-link" onClick={() => setOpen(r)}>
                <Td label="What" lead><button type="button" className="link-button" onClick={(e) => { e.stopPropagation(); setOpen(r) }}>{r.title}</button>{r.about && <div className="text-xs text-muted">{r.about}</div>}</Td>
                <Td label="Changed">{r.changes.length === 0 ? <span className="text-muted">—</span> : `${r.changes.slice(0, PREVIEW).map(inShort).join(', ')}${r.changes.length > PREVIEW ? ` and ${r.changes.length - PREVIEW} more` : ''}`}</Td>
                <Td label="By">{r.by}</Td>
                <Td label="When">{formatDateTimeLong(r.at)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <Pagination page={page} pages={pages} onChange={(p) => go(show, p)} />
      {open && (
        <Modal title={open.title} subtitle={[open.about, open.by, formatDateTimeLong(open.at)].filter(Boolean).join(' · ')} onClose={() => setOpen(null)} size="lg">
          {open.changes.length === 0 ? <p className="text-sm text-muted">Nothing more was recorded for this change</p> : (
            <Table stack>
              <thead><tr><th>Detail</th><th>Before</th><th>After</th></tr></thead>
              <tbody>
                {open.changes.map((c) => (
                  <tr key={c.label}>
                    <Td label="Detail" lead className="font-semibold">{c.label}</Td>
                    <Td label="Before">{c.before ?? <span className="text-muted">—</span>}</Td>
                    <Td label="After">{c.after ?? <span className="text-muted">—</span>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Modal>
      )}
    </>
  )
}
