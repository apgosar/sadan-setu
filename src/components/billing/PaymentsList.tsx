'use client'

import Link from 'next/link'
import { Ban, FileText, Image as ImageIcon, Plus, Undo2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Button, ButtonLink, Card, EmptyRow, FilterChips, Input, Modal, PageHeader, StatCard, StatusBadge, Table, Td, TextField, WhatsAppLogo, cn, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { formatDate, formatPaise } from '@/lib/format'
import { isoDay } from '@/lib/billing/periods'
import { paymentModeLabel, referenceLabel } from '@/lib/status'

interface Row {
  id: string; receiptNo: string | null; paidOn: string; unitId: string; unitNumber: string; amountPaise: number
  mode: string; reference: string | null; bankName: string | null; payerName: string | null; chequeDate: string | null
  status: string; statusDate: string | null; statusReason: string | null; notes: string | null
  hasProof: boolean; receiptSent: boolean; hasMobile: boolean
}
type Show = 'month' | 'all' | 'cheques' | 'returned'

/** Money received, newest first, with each payment's receipt, photo and what happened to it. */
export default function PaymentsList({ rows, canBill, whatsappLive, capped }: { rows: Row[]; canBill: boolean; whatsappLive: boolean; capped: boolean }) {
  const [show, setShow] = useState<Show>('all')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<Row | null>(null)
  const thisMonth = isoDay(new Date()).slice(0, 7)

  const q = query.trim().toLowerCase()
  const shown = rows
    .filter((r) => show === 'all' || (show === 'month' ? r.paidOn.startsWith(thisMonth) : show === 'cheques' ? r.mode === 'CHEQUE' : r.status !== 'RECORDED'))
    .filter((r) => !q || [r.unitNumber, r.receiptNo ?? '', r.reference ?? '', r.payerName ?? ''].some((v) => v.toLowerCase().includes(q)))
  const received = rows.filter((r) => r.status === 'RECORDED' && r.paidOn.startsWith(thisMonth))

  return (
    <>
      <PageHeader subtitle="Each payment gets a receipt number; a bounced cheque or a reversed payment stays listed" actions={canBill ? <ButtonLink href="/payments/new" variant="primary"><Plus /> Record payment</ButtonLink> : undefined} />
      <div className="grid grid-tiles gap-4 mb-4">
        <StatCard label="Received this month" value={formatPaise(received.reduce((s, r) => s + r.amountPaise, 0))} note={`${received.length} payment${received.length === 1 ? '' : 's'}`} />
        <StatCard label="Bounced or reversed" value={rows.filter((r) => r.status !== 'RECORDED').length} tone={rows.some((r) => r.status === 'BOUNCED') ? 'warning' : undefined} note="kept for the record" />
      </div>
      <div className="toolbar">
        <Input type="search" className="search-input" aria-label="Search payments" placeholder="Unit, receipt, UTR or name" value={query} onChange={(e) => setQuery(e.target.value)} />
        <FilterChips<Show> label="Show" value={show} onChange={setShow} options={[
          { value: 'all', label: 'All' }, { value: 'month', label: 'This month' }, { value: 'cheques', label: 'Cheques' }, { value: 'returned', label: 'Bounced or reversed' },
        ]} />
      </div>
      <Card flush>
        <Table stack>
          <thead><tr><th>Date</th><th>Receipt</th><th>Unit</th><th>From</th><th className="text-right">Amount</th><th>How</th><th>Status</th></tr></thead>
          <tbody>
            {shown.length === 0 && <EmptyRow colSpan={7}>{rows.length === 0 ? 'No payments recorded yet' : 'No payments match'}</EmptyRow>}
            {shown.map((r) => (
              <tr key={r.id} className="row-link" onClick={() => setOpen(r)}>
                <Td label="Date" lead>{formatDate(r.paidOn)}</Td>
                <Td label="Receipt"><button type="button" className="link-button" onClick={(e) => { e.stopPropagation(); setOpen(r) }}>{r.receiptNo}</button></Td>
                <Td label="Unit"><Link href={`/units/${r.unitId}?tab=ledger`} onClick={(e) => e.stopPropagation()}>{r.unitNumber}</Link></Td>
                <Td label="From">{r.payerName ?? '—'}</Td>
                <Td label="Amount" className={cn('text-right amount font-semibold', r.status !== 'RECORDED' && 'text-muted')}>{formatPaise(r.amountPaise)}</Td>
                <Td label="How">{paymentModeLabel(r.mode)}{r.reference ? <span className="text-xs text-muted"> · {r.reference}</span> : null}</Td>
                <Td label="Status"><StatusBadge kind="payment" status={r.status} /></Td>
              </tr>
            ))}
          </tbody>
        </Table>
        {capped && <p className="text-xs text-muted p-4">Showing the latest payments. Older ones are on each unit&apos;s account.</p>}
      </Card>
      {open && <PaymentModal payment={open} canBill={canBill} whatsappLive={whatsappLive} onClose={() => setOpen(null)} />}
    </>
  )
}

function PaymentModal({ payment: p, canBill, whatsappLive, onClose }: { payment: Row; canBill: boolean; whatsappLive: boolean; onClose: () => void }) {
  const router = useRouter()
  const toast = useToast()
  const [marking, setMarking] = useState<'BOUNCED' | 'REVERSED' | null>(null)
  const [date, setDate] = useState(isoDay(new Date()))
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function send() {
    setBusy(true); setError('')
    try {
      const res = await fetchJson<{ data: { status: string } }>(`/api/payments/${p.id}/send`, { method: 'POST' })
      toast.success(res.data.status === 'SIMULATED' ? 'Receipt sent (test mode)' : 'Receipt sent on WhatsApp')
      router.refresh()
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function mark(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await fetchJson(`/api/payments/${p.id}/status`, jsonRequest('POST', { status: marking, date, reason }))
      toast.success(marking === 'BOUNCED' ? 'Marked as bounced: the amount is due again' : 'Payment reversed')
      router.refresh()
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const row = (label: string, value: React.ReactNode) => (value ? <div className="kv-row"><span className="kv-label">{label}</span><span className="kv-value">{value}</span></div> : null)
  return (
    <Modal title={`${formatPaise(p.amountPaise)} from ${p.unitNumber}`} subtitle={`Receipt ${p.receiptNo} · ${formatDate(p.paidOn)}`} onClose={onClose} dismissible={!busy}
      footer={marking ? (
        <><Button onClick={() => setMarking(null)} disabled={busy}>Back</Button><Button variant="danger" type="submit" form="mark-payment" loading={busy}>{marking === 'BOUNCED' ? 'Mark bounced' : 'Reverse payment'}</Button></>
      ) : (
        <>
          <ButtonLink href={`/api/payments/${p.id}/receipt`} target="_blank" rel="noreferrer"><FileText /> Receipt</ButtonLink>
          {p.hasProof && <ButtonLink href={`/api/payments/${p.id}/proof`} target="_blank" rel="noreferrer"><ImageIcon /> Photo</ButtonLink>}
          {canBill && p.status === 'RECORDED' && <Button variant="primary" onClick={send} loading={busy} disabled={!p.hasMobile}><WhatsAppLogo /> {p.receiptSent ? 'Send again' : 'Send receipt'}</Button>}
        </>
      )}>
      {error && <Alert variant="danger" className="mb-3">{error}</Alert>}
      {marking ? (
        <form id="mark-payment" onSubmit={mark} className="form-grid">
          <p className="form-span-all text-sm">{marking === 'BOUNCED' ? 'The cheque amount becomes due again, and interest runs as if it had not been paid.' : 'The payment stops counting. Use this for a payment entered by mistake.'} The receipt keeps its number, marked {marking === 'BOUNCED' ? 'bounced' : 'reversed'}.</p>
          <TextField label={marking === 'BOUNCED' ? 'Returned on' : 'Date'} type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
          <TextField label="Reason" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder={marking === 'BOUNCED' ? 'Insufficient funds' : 'Entered twice'} />
        </form>
      ) : (
        <>
          <div className="kv-list">
            {row('Status', <StatusBadge kind="payment" status={p.status} />)}
            {row('How', paymentModeLabel(p.mode))}
            {row(referenceLabel(p.mode).replace(' (optional)', ''), p.reference)}
            {row('Cheque date', p.chequeDate ? formatDate(p.chequeDate) : null)}
            {row('Bank', p.bankName)}
            {row('Paid by', p.payerName)}
            {row('Notes', p.notes)}
            {row(p.status === 'BOUNCED' ? 'Bounced on' : 'Reversed on', p.statusDate ? `${formatDate(p.statusDate)}: ${p.statusReason}` : null)}
            {row('Receipt on WhatsApp', p.receiptSent ? (whatsappLive ? 'Sent' : 'Sent (test mode)') : p.hasMobile ? 'Not sent' : 'No mobile number for this unit')}
          </div>
          {canBill && p.status === 'RECORDED' && (
            <div className="flex gap-2 wrap mt-4">
              {p.mode === 'CHEQUE' && <Button size="sm" variant="ghost" onClick={() => setMarking('BOUNCED')}><Ban /> Cheque bounced</Button>}
              <Button size="sm" variant="ghost" onClick={() => setMarking('REVERSED')}><Undo2 /> Reverse</Button>
            </div>
          )}
        </>
      )}
    </Modal>
  )
}
