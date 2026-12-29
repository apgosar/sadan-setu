'use client'

import { Upload } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Button, ButtonLink, Card, EmptyRow, EmptyState, FilterChips, Input, Modal, PageHeader, SelectField, StatCard, StatusBadge, Table, Td, TextField, cn, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { formatDate, formatPaise } from '@/lib/format'
import { PAYMENT_MODES, referenceLabel } from '@/lib/status'

interface Entry {
  id: string; date: string; narration: string; reference: string | null; amountPaise: number; status: string; note: string | null; matchedWith: string | null
  mode: string; foundReference: string | null
  /** Payments already recorded that look like this entry */
  payments: { id: string; label: string }[]
  vouchers: { id: string; label: string }[]
  /** Units that may have paid it */
  units: { unitId: string; reason: string }[]
}
type Show = 'open' | 'out' | 'matched' | 'ignored'

/** The bank statement beside the payments recorded here: what is matched, and what still needs a payment or an explanation. */
export default function BankEntries({ entries, units, loaded, waiting, books }: { entries: Entry[]; units: { id: string; label: string }[]; loaded: { from: string; to: string; count: number } | null; waiting: number; /** The accounts are set up, so an entry can go into the books */ books: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [show, setShow] = useState<Show>('open')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [result, setResult] = useState<{ added: number; already: number; matched: number; skipped: number } | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<{ entry: Entry; as: 'payment' | 'ignore' } | null>(null)

  const lists: Record<Show, Entry[]> = {
    open: entries.filter((e) => e.status === 'UNMATCHED' && e.amountPaise > 0),
    out: entries.filter((e) => e.status === 'UNMATCHED' && e.amountPaise < 0),
    matched: entries.filter((e) => e.status === 'MATCHED'),
    ignored: entries.filter((e) => e.status === 'IGNORED'),
  }
  const q = query.trim().toLowerCase()
  const shown = lists[show].filter((e) => !q || [e.narration, e.reference ?? '', e.matchedWith ?? '', String(Math.abs(e.amountPaise) / 100)].some((v) => v.toLowerCase().includes(q)))

  async function load(file: File | undefined) {
    if (!file) return
    setBusy('load'); setError(''); setResult(null)
    const form = new FormData()
    form.set('file', file)
    try {
      setResult((await fetchJson('/api/bank-entries/import', { method: 'POST', body: form })).data)
      router.refresh()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(null)
      if (input.current) input.current.value = ''
    }
  }
  async function act(id: string, body: Record<string, unknown>, done: string) {
    setBusy(id)
    try {
      await fetchJson(`/api/bank-entries/${id}`, jsonRequest('PATCH', body))
      toast.success(done)
      router.refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(null)
    }
  }
  const unitLabel = (id: string) => units.find((u) => u.id === id)?.label ?? ''

  return (
    <>
      <PageHeader subtitle="Load the statement from the bank's site; money received is matched with the payments recorded here"
        actions={<Button variant="primary" loading={busy === 'load'} onClick={() => input.current?.click()}><Upload /> Load statement</Button>} />
      <input ref={input} type="file" accept=".xlsx,.csv,text/csv" hidden onChange={(e) => load(e.target.files?.[0])} />
      {error && <Alert variant="danger" className="mb-4">{error}</Alert>}
      {result && (
        <Alert variant="success" className="mb-4">
          {result.added} new transaction{result.added === 1 ? '' : 's'} loaded{result.already ? `, ${result.already} already here` : ''}. {result.matched} matched by amount and reference.
          {result.skipped ? ` ${result.skipped} row${result.skipped === 1 ? '' : 's'} without an amount passed over.` : ''}
        </Alert>
      )}
      {!loaded ? (
        <Card>
          <EmptyState title="No bank statement loaded yet">
            <p>On the bank&apos;s site, download the account statement as Excel (.xlsx) or CSV, then load it here. Loading the same dates again adds nothing twice.</p>
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="grid grid-tiles gap-4 mb-4">
            <StatCard label="Received, to match" value={lists.open.length} tone={lists.open.length ? 'warning' : undefined} note={formatPaise(lists.open.reduce((s, e) => s + e.amountPaise, 0))} />
            <StatCard label="Payments not on the statement" value={waiting} note="recorded here, not matched yet" />
            <StatCard label="Statement loaded" value={loaded.count} note={`${formatDate(loaded.from)} to ${formatDate(loaded.to)}`} />
          </div>
          <div className="toolbar">
            <Input type="search" className="search-input" aria-label="Search the statement" placeholder="Name, reference or amount" value={query} onChange={(e) => setQuery(e.target.value)} />
            <FilterChips<Show> label="Show" value={show} onChange={setShow} options={[
              { value: 'open', label: `To match (${lists.open.length})` }, { value: 'out', label: `Money out (${lists.out.length})` }, { value: 'matched', label: 'Matched' }, { value: 'ignored', label: 'Set aside' },
            ]} />
          </div>
          <Card flush>
            <Table stack>
              <thead><tr><th>Date</th><th>Bank&apos;s description</th><th className="text-right">Amount</th><th>{show === 'open' || show === 'out' ? 'Looks like' : 'What it is'}</th><th /></tr></thead>
              <tbody>
                {shown.length === 0 && <EmptyRow colSpan={5}>{show === 'open' ? 'Everything received is matched' : 'Nothing here'}</EmptyRow>}
                {shown.map((e) => (
                  <tr key={e.id}>
                    <Td label="Date" lead>{formatDate(e.date)}</Td>
                    <Td label="Description"><div className="bank-text">{e.narration || '—'}</div>{e.reference && <div className="text-xs text-muted">{e.reference}</div>}</Td>
                    <Td label="Amount" className={cn('text-right amount font-semibold', e.amountPaise > 0 && 'amount-credit')}>{formatPaise(e.amountPaise)}</Td>
                    <Td label={show === 'open' ? 'Looks like' : 'What it is'}>
                      {e.status !== 'UNMATCHED' ? <><StatusBadge kind="bank" status={e.status} /> {e.matchedWith ?? e.note}</>
                        : e.payments.length > 0 ? e.payments.map((p) => <div key={p.id}><Button size="sm" disabled={busy === e.id} onClick={() => act(e.id, { action: 'match', paymentId: p.id }, 'Matched')}>Match {p.label}</Button></div>)
                          : e.vouchers.length > 0 ? e.vouchers.map((v) => <div key={v.id}><Button size="sm" disabled={busy === e.id} onClick={() => act(e.id, { action: 'matchVoucher', voucherId: v.id }, 'Matched')}>Match {v.label}</Button></div>)
                          : e.units.length > 0 ? <span className="text-sm">{unitLabel(e.units[0].unitId)}<span className="text-xs text-muted"> · {e.units[0].reason}</span></span> : '—'}
                    </Td>
                    <Td label="">
                      <span className="flex gap-1 wrap">
                        {e.status === 'UNMATCHED' && e.amountPaise > 0 && <Button size="sm" variant="primary" onClick={() => setOpen({ entry: e, as: 'payment' })}>Record payment</Button>}
                        {e.status === 'UNMATCHED' && books && <ButtonLink size="sm" variant={e.amountPaise < 0 ? 'primary' : 'secondary'} href={`/vouchers/new?entry=${e.id}`}>{e.amountPaise < 0 ? 'Make voucher' : 'Other receipt'}</ButtonLink>}
                        {e.status === 'UNMATCHED' && <Button size="sm" variant="ghost" onClick={() => setOpen({ entry: e, as: 'ignore' })}>Set aside</Button>}
                        {e.status !== 'UNMATCHED' && <Button size="sm" variant="ghost" loading={busy === e.id} onClick={() => act(e.id, { action: 'undo' }, 'Put back to match')}>Undo</Button>}
                      </span>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </>
      )}
      {open?.as === 'payment' && <PaymentFromBank entry={open.entry} units={units} onClose={() => setOpen(null)} />}
      {open?.as === 'ignore' && <SetAside entry={open.entry} onClose={() => setOpen(null)} />}
    </>
  )
}

function PaymentFromBank({ entry, units, onClose }: { entry: Entry; units: { id: string; label: string }[]; onClose: () => void }) {
  const router = useRouter()
  const toast = useToast()
  const [v, setV] = useState({ unitId: entry.units[0]?.unitId ?? '', mode: entry.mode, reference: entry.foundReference ?? '', payerName: '' })
  const [duplicate, setDuplicate] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(ev: FormEvent) {
    ev.preventDefault()
    setSaving(true); setError('')
    try {
      const res = await fetchJson<{ data: { receiptNo: string } }>(`/api/bank-entries/${entry.id}/payment`, jsonRequest('POST', { ...v, amount: entry.amountPaise / 100, paidOn: entry.date, notes: `Bank statement: ${entry.narration}`.slice(0, 500), allowDuplicate: duplicate }))
      toast.success(`Payment recorded, receipt ${res.data.receiptNo}`)
      router.refresh()
      onClose()
    } catch (err) {
      const message = errorMessage(err)
      setError(message)
      setDuplicate(/already recorded/.test(message))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={`Record ${formatPaise(entry.amountPaise)}`} subtitle={`On the bank statement on ${formatDate(entry.date)}`} onClose={onClose} dismissible={!saving}
      footer={<><Button onClick={onClose} disabled={saving}>Cancel</Button><Button type="submit" form="bank-payment" variant="primary" loading={saving}>{duplicate ? 'Save anyway' : 'Record payment'}</Button></>}>
      <form id="bank-payment" onSubmit={submit} className="form-grid">
        {error && <div className="form-span-all"><Alert variant="danger">{error}</Alert></div>}
        <p className="form-span-all bank-text text-muted">{entry.narration}</p>
        <SelectField label="Unit that paid" required value={v.unitId} onChange={(e) => setV((o) => ({ ...o, unitId: e.target.value }))} wrapperClassName="form-span-all" hint={entry.units.find((u) => u.unitId === v.unitId)?.reason}>
          <option value="">Choose the unit</option>
          {units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
        </SelectField>
        <SelectField label="How it was paid" value={v.mode} onChange={(e) => setV((o) => ({ ...o, mode: e.target.value }))}>
          {PAYMENT_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </SelectField>
        <TextField label={referenceLabel(v.mode)} value={v.reference} onChange={(e) => { setDuplicate(false); setV((o) => ({ ...o, reference: e.target.value })) }} />
        <TextField label="Paid by" value={v.payerName} onChange={(e) => setV((o) => ({ ...o, payerName: e.target.value }))} wrapperClassName="form-span-all" hint="Blank = the member" />
      </form>
    </Modal>
  )
}

function SetAside({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const router = useRouter()
  const toast = useToast()
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  async function submit(ev: FormEvent) {
    ev.preventDefault()
    setSaving(true); setError('')
    try {
      await fetchJson(`/api/bank-entries/${entry.id}`, jsonRequest('PATCH', { action: 'ignore', note }))
      toast.success('Set aside')
      router.refresh()
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }
  return (
    <Modal title="Set this entry aside" subtitle={`${formatPaise(entry.amountPaise)} on ${formatDate(entry.date)}`} size="sm" onClose={onClose} dismissible={!saving}
      footer={<><Button onClick={onClose} disabled={saving}>Cancel</Button><Button type="submit" form="bank-ignore" variant="primary" loading={saving}>Set aside</Button></>}>
      <form id="bank-ignore" onSubmit={submit}>
        {error && <Alert variant="danger" className="mb-3">{error}</Alert>}
        <p className="bank-text text-muted mb-3">{entry.narration}</p>
        <TextField label="What is it?" required value={note} onChange={(e) => setNote(e.target.value)} placeholder="Interest on savings account" />
      </form>
    </Modal>
  )
}
