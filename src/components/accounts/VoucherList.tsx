'use client'

import { Plus } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { ButtonLink, Card, EmptyRow, FilterChips, Input, PageHeader, StatusBadge, Table, Td } from '@/components/ui'
import { formatDate, formatPaise } from '@/lib/format'
import { VOUCHER_KINDS, voucherKindLabel, type VoucherKind } from '@/lib/status'

interface Row { id: string; number: string; kind: string; date: string; party: string | null; narration: string; accounts: string; amountPaise: number; status: string; papers: number }

export default function VoucherList({ vouchers, canEdit, limit }: { vouchers: Row[]; canEdit: boolean; limit: number }) {
  const [show, setShow] = useState<'all' | VoucherKind>('all')
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const shown = vouchers.filter((v) => (show === 'all' || v.kind === show) && (!q || [v.number, v.party ?? '', v.narration, v.accounts, String(v.amountPaise / 100)].some((x) => x.toLowerCase().includes(q))))
  return (
    <>
      <PageHeader subtitle="What the society pays, other money it receives, transfers and adjustments" actions={canEdit ? <ButtonLink variant="primary" href="/vouchers/new"><Plus /> New voucher</ButtonLink> : undefined} />
      <div className="toolbar">
        <Input type="search" className="search-input" aria-label="Search vouchers" placeholder="Number, name or amount" value={query} onChange={(e) => setQuery(e.target.value)} />
        <FilterChips<'all' | VoucherKind> label="Show" value={show} onChange={setShow} options={[{ value: 'all', label: 'All' }, ...VOUCHER_KINDS.map((k) => ({ value: k.value, label: k.label }))]} />
      </div>
      <Card flush>
        <Table stack>
          <thead><tr><th>Number</th><th>Date</th><th>Kind</th><th>For</th><th className="text-right">Amount</th><th>Status</th></tr></thead>
          <tbody>
            {shown.length === 0 && <EmptyRow colSpan={6}>{vouchers.length ? 'No voucher matches' : 'No vouchers yet'}</EmptyRow>}
            {shown.map((v) => (
              <tr key={v.id}>
                <Td lead><Link href={`/vouchers/${v.id}`} className="font-semibold">{v.number}</Link></Td>
                <Td label="Date">{formatDate(v.date)}</Td>
                <Td label="Kind">{voucherKindLabel(v.kind)}</Td>
                <Td label="For">{[v.party, v.narration].filter(Boolean).join(': ')}<div className="text-xs text-muted">{v.accounts}</div></Td>
                <Td label="Amount" className="text-right amount">{formatPaise(v.amountPaise)}</Td>
                <Td label="Status"><StatusBadge kind="voucher" status={v.status} />{v.papers === 0 && v.kind === 'PAYMENT' && v.status === 'POSTED' && <div className="text-xs text-muted">No bill uploaded</div>}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
        {vouchers.length === limit && <p className="text-xs text-muted p-4">Showing the latest {limit}. The voucher register in Reports has all of them.</p>}
      </Card>
    </>
  )
}
