'use client'

import { FileText, Plus, QrCode } from 'lucide-react'
import { useState } from 'react'
import UpiQr, { type UpiCode } from './UpiQr'
import { Button, ButtonLink, Card, CardHeader, EmptyRow, StatCard, Table, Td, cn } from '@/components/ui'
import { formatDate, formatPaise } from '@/lib/format'

export interface LedgerView {
  /** The UPI code for what the unit owes; null when it owes nothing or the society has no UPI ID */
  upi: UpiCode | null
  balancePaise: number
  overduePaise: number
  daysOverdue: number
  unbilledInterestPaise: number
  /** Newest first */
  entries: { date: string; kind: 'OPENING' | 'BILL' | 'PAYMENT'; id: string | null; ref: string; debitPaise: number; creditPaise: number; balancePaise: number }[]
}

/** A unit's account with the society: bills and payments with the running balance, newest first. */
export default function UnitLedger({ unitId, ledger, canBill }: { unitId: string; ledger: LedgerView; canBill: boolean }) {
  const [qr, setQr] = useState(false)
  const link = (e: LedgerView['entries'][number]) =>
    e.kind === 'BILL' && e.id ? `/api/bills/${e.id}/pdf` : e.kind === 'PAYMENT' && e.id ? `/api/payments/${e.id}/receipt` : null

  return (
    <>
      <div className="grid grid-tiles gap-4 mb-4">
        <StatCard label={ledger.balancePaise < 0 ? 'Paid in advance' : 'Owes'} value={formatPaise(Math.abs(ledger.balancePaise))} tone={ledger.balancePaise > 0 ? 'warning' : undefined} />
        <StatCard label="Overdue" value={formatPaise(ledger.overduePaise)} note={ledger.daysOverdue ? `oldest ${ledger.daysOverdue} days late` : 'nothing late'} />
        <StatCard label="Interest so far" value={formatPaise(ledger.unbilledInterestPaise)} note="added on the next bill" />
      </div>
      <Card flush>
        <div className="card-intro">
          <CardHeader title="Account" actions={(
            <>
              <ButtonLink size="sm" href={`/api/units/${unitId}/statement`} target="_blank" rel="noreferrer"><FileText /> Statement</ButtonLink>
              {ledger.upi && <Button size="sm" onClick={() => setQr(true)}><QrCode /> UPI code</Button>}
              {canBill && <ButtonLink size="sm" variant="primary" href={`/payments/new?unit=${unitId}`}><Plus /> Record payment</ButtonLink>}
            </>
          )} />
        </div>
        <Table stack>
          <thead><tr><th>Date</th><th>Particulars</th><th className="text-right">Billed</th><th className="text-right">Paid</th><th className="text-right">Balance</th></tr></thead>
          <tbody>
            {ledger.entries.length === 0 && <EmptyRow colSpan={5}>No bills or payments yet</EmptyRow>}
            {ledger.entries.map((e, i) => {
              const href = link(e)
              return (
                <tr key={`${e.kind}-${e.id ?? i}`}>
                  <Td label="Date" lead>{formatDate(e.date)}</Td>
                  <Td label="Particulars">{href ? <a href={href} target="_blank" rel="noreferrer">{e.ref}</a> : e.ref}</Td>
                  <Td label="Billed" className="text-right amount">{e.debitPaise ? formatPaise(e.debitPaise) : '—'}</Td>
                  <Td label="Paid" className="text-right amount amount-credit">{e.creditPaise ? formatPaise(e.creditPaise) : '—'}</Td>
                  <Td label="Balance" className={cn('text-right amount font-semibold', e.balancePaise > 0 && 'amount-due')}>{e.balancePaise < 0 ? `${formatPaise(-e.balancePaise)} Cr` : formatPaise(e.balancePaise)}</Td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      </Card>
      {qr && ledger.upi && <UpiQr code={ledger.upi} amountPaise={ledger.balancePaise} onClose={() => setQr(false)} />}
    </>
  )
}
