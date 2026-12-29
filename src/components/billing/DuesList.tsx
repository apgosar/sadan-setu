'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button, ButtonLink, Card, EmptyRow, FilterChips, Input, PageHeader, StatCard, StatusBadge, Table, Td, WhatsAppLogo, cn, useConfirm, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { formatDate, formatPaise, formatRupeesCompact } from '@/lib/format'
import { formatPhone } from '@/lib/phone'
import { OVERDUE_DAYS } from '@/lib/billing/ledger'

interface Row {
  id: string; unitNumber: string; building: string; name: string; mobile: string | null
  balancePaise: number; overduePaise: number; daysOverdue: number; interestPaise: number
  reminder: { date: string; status: string } | null
  lastPayment: { date: string; amountPaise: number } | null
}
type Show = 'owing' | 'overdue' | 'advance' | 'all'
type Sort = 'amount' | 'unit' | 'age'

/** Who owes the society what, worked out from each unit's account. */
export default function DuesList({ rows, canBill }: { rows: Row[]; canBill: boolean }) {
  const [show, setShow] = useState<Show>('owing')
  const [sort, setSort] = useState<Sort>('amount')
  const [query, setQuery] = useState('')
  const [sending, setSending] = useState<string | null>(null)
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()

  const owing = rows.filter((r) => r.balancePaise > 0)
  const overdue = rows.filter((r) => r.balancePaise > 0 && r.daysOverdue > OVERDUE_DAYS)
  const advance = rows.filter((r) => r.balancePaise < 0)
  const q = query.trim().toLowerCase()
  const shown = (show === 'owing' ? owing : show === 'overdue' ? overdue : show === 'advance' ? advance : rows)
    .filter((r) => !q || [r.unitNumber, r.name, r.building].some((v) => v.toLowerCase().includes(q)))
  const sorted = sort === 'unit' ? shown : [...shown].sort((a, b) => (sort === 'amount' ? b.balancePaise - a.balancePaise : b.daysOverdue - a.daysOverdue))
  const total = (list: Row[]) => list.reduce((s, r) => s + r.balancePaise, 0)
  const toRemind = sorted.filter((r) => r.balancePaise > 0)

  async function remind(list: Row[], key: string) {
    const one = list.length === 1
    if (!(await confirm({
      title: one ? `Remind ${list[0].unitNumber}?` : `Remind ${list.length} units?`,
      message: `${one ? 'A WhatsApp message' : 'Each gets a WhatsApp message'} with the amount due. Units without a mobile number, or reminded in the last 2 days, are left out.`,
      confirmLabel: 'Send',
    }))) return
    setSending(key)
    try {
      const { data } = await fetchJson<{ data: { queued: number; noMobile: number; skipped: number } }>('/api/reminders', jsonRequest('POST', { unitIds: list.map((r) => r.id) }))
      const left = [data.noMobile ? `${data.noMobile} without a mobile number` : '', data.skipped ? `${data.skipped} reminded recently` : ''].filter(Boolean).join(', ')
      toast.success(`${data.queued} reminder${data.queued === 1 ? '' : 's'} going out${left ? ` (left out: ${left})` : ''}`)
      router.refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSending(null)
    }
  }

  return (
    <>
      <PageHeader subtitle="What each unit owes today: unpaid bills, dues brought forward, less payments" actions={canBill ? (
        <>
          {toRemind.length > 0 && <Button onClick={() => remind(toRemind, 'all')} loading={sending === 'all'}><WhatsAppLogo /> Remind {toRemind.length === 1 ? '1 unit' : `${toRemind.length} units`}</Button>}
          <ButtonLink href="/payments/new" variant="primary">Record payment</ButtonLink>
        </>
      ) : undefined} />
      <div className="grid grid-tiles gap-4 mb-4">
        <StatCard label="Outstanding" value={formatRupeesCompact(total(owing) / 100)} exact={formatPaise(total(owing))} note={`${owing.length} unit${owing.length === 1 ? '' : 's'} owe`} />
        <StatCard label={`Overdue over ${OVERDUE_DAYS} days`} value={formatRupeesCompact(total(overdue) / 100)} exact={formatPaise(total(overdue))} tone={overdue.length ? 'warning' : undefined} note={`${overdue.length} unit${overdue.length === 1 ? '' : 's'}`} />
        <StatCard label="Interest not yet billed" value={formatRupeesCompact(rows.reduce((s, r) => s + r.interestPaise, 0) / 100)} note="goes on the next bills" />
        <StatCard label="Paid in advance" value={formatRupeesCompact(-total(advance) / 100)} note={`${advance.length} unit${advance.length === 1 ? '' : 's'}`} />
      </div>
      <div className="toolbar">
        <Input type="search" className="search-input" aria-label="Search units" placeholder="Unit or name" value={query} onChange={(e) => setQuery(e.target.value)} />
        <FilterChips<Show> label="Show" value={show} onChange={setShow} options={[
          { value: 'owing', label: `Owing (${owing.length})` }, { value: 'overdue', label: `Over ${OVERDUE_DAYS} days (${overdue.length})` },
          { value: 'advance', label: `Advance (${advance.length})` }, { value: 'all', label: 'All units' },
        ]} />
        <FilterChips<Sort> label="Sort" value={sort} onChange={setSort} options={[{ value: 'amount', label: 'Amount' }, { value: 'age', label: 'Oldest' }, { value: 'unit', label: 'Unit' }]} />
      </div>
      <Card flush>
        <Table stack="tablet">
          <thead><tr><th>Unit</th><th>Member</th><th className="text-right">Owes</th><th className="text-right">Overdue</th><th>Oldest due</th><th>Last payment</th>{canBill && <th />}</tr></thead>
          <tbody>
            {sorted.length === 0 && <EmptyRow colSpan={canBill ? 7 : 6}>{show === 'owing' ? 'No unit owes anything' : 'No units match'}</EmptyRow>}
            {sorted.map((r) => (
              <tr key={r.id}>
                <Td label="Unit" lead><Link href={`/units/${r.id}?tab=ledger`} className="font-semibold">{r.unitNumber}</Link> <span className="text-xs text-muted">{r.building}</span></Td>
                <Td label="Member">{r.name || '—'}{r.mobile && <div className="text-xs text-muted">{formatPhone(r.mobile)}</div>}</Td>
                <Td label="Owes" className={cn('text-right amount', r.balancePaise > 0 ? 'amount-due' : r.balancePaise < 0 && 'amount-credit')}>{r.balancePaise < 0 ? `${formatPaise(-r.balancePaise)} advance` : formatPaise(r.balancePaise)}</Td>
                <Td label="Overdue" className="text-right amount">{r.overduePaise ? formatPaise(r.overduePaise) : '—'}</Td>
                <Td label="Oldest due">{r.daysOverdue ? <span className={cn(r.daysOverdue > OVERDUE_DAYS && 'text-danger')}>{r.daysOverdue} days late</span> : r.balancePaise > 0 ? 'Not yet due' : '—'}</Td>
                <Td label="Last payment">{r.lastPayment ? `${formatPaise(r.lastPayment.amountPaise)} on ${formatDate(r.lastPayment.date)}` : 'None'}{r.reminder && <div className="text-xs text-muted">Reminder {formatDate(r.reminder.date)} <StatusBadge kind="send" status={r.reminder.status} /></div>}</Td>
                {canBill && <Td label="">
                  <span className="flex gap-1">
                    <ButtonLink size="sm" href={`/payments/new?unit=${r.id}`}>Record payment</ButtonLink>
                    {r.balancePaise > 0 && <Button size="sm" variant="ghost" icon aria-label={`Remind ${r.unitNumber}`} title="Send a reminder" loading={sending === r.id} disabled={!r.mobile} onClick={() => remind([r], r.id)}><WhatsAppLogo /></Button>}
                  </span>
                </Td>}
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  )
}
