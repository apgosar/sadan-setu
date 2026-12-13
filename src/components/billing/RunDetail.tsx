'use client'

import Link from 'next/link'
import { ArrowLeft, CheckCheck, FileText, RefreshCw, Send, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Button, ButtonLink, Card, EmptyRow, Input, Modal, PageHeader, Select, StatCard, StatusBadge, Table, Td, WhatsAppLogo, cn, useConfirm, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { formatDate, formatPaise } from '@/lib/format'
import { formatPhone } from '@/lib/phone'

interface LineRow { headId: string | null; name: string; amountPaise: number; basis: string | null }
interface BillRow {
  id: string; number: string | null; status: string; unitId: string; unitNumber: string; building: string
  billedToName: string | null; billedToMobile: string | null; chargesPaise: number; interestPaise: number
  previousBalancePaise: number; totalDuePaise: number; sendStatus: string; lines: LineRow[]
}
interface Run { id: string; label: string; status: string; billDate: string; dueDate: string }

const sum = (rows: BillRow[], k: 'chargesPaise' | 'interestPaise' | 'previousBalancePaise' | 'totalDuePaise') => rows.reduce((s, r) => s + r[k], 0)

/** One run's bills: checked and corrected as drafts, then issued and sent. */
export default function RunDetail({ run, bills, heads, canBill, whatsappLive }: { run: Run; bills: BillRow[]; heads: { id: string; name: string; method: string }[]; canBill: boolean; whatsappLive: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()
  const [busy, setBusy] = useState('')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<BillRow | null>(null)
  const draft = run.status === 'DRAFT'
  const sending = bills.some((b) => b.sendStatus === 'QUEUED')

  // While bills go out in the background, look again every few seconds
  useEffect(() => {
    if (!sending) return
    const t = setInterval(() => router.refresh(), 3000)
    return () => clearInterval(t)
  }, [sending, router])

  async function act(name: string, run: () => Promise<void>) {
    setBusy(name)
    try { await run() } catch (err) { toast.error(errorMessage(err)) } finally { setBusy('') }
  }

  const recalculate = () => act('recalc', async () => {
    await fetchJson(`/api/bill-runs/${run.id}/recalculate`, { method: 'POST' })
    toast.success('Bills worked out again')
    router.refresh()
  })
  const issue = async () => {
    if (!(await confirm({ title: `Issue the bills for ${run.label}?`, message: 'They are numbered and count in every unit\'s dues. Issued bills cannot be changed.', confirmLabel: 'Issue bills' }))) return
    await act('issue', async () => {
      const res = await fetchJson<{ data: { issued: number } }>(`/api/bill-runs/${run.id}/issue`, { method: 'POST' })
      toast.success(`${res.data.issued} bills issued`)
      router.refresh()
    })
  }
  const remove = async () => {
    if (!(await confirm({ title: `Delete the draft bills for ${run.label}?`, message: 'You can make them again afterwards.', confirmLabel: 'Delete draft', danger: true }))) return
    await act('delete', async () => {
      await fetchJson(`/api/bill-runs/${run.id}`, { method: 'DELETE' })
      toast.success('Draft deleted')
      router.push('/billing')
    })
  }
  const sendAll = async (again = false) => {
    if (again && !(await confirm({ title: 'Send every bill again?', message: 'Members who already have the bill get it a second time.', confirmLabel: 'Send again' }))) return
    await act('send', async () => {
      const res = await fetchJson<{ data: { queued: number } }>(`/api/bill-runs/${run.id}/send`, jsonRequest('POST', { again }))
      toast.success(res.data.queued ? `Sending ${res.data.queued} bills on WhatsApp` : 'Every bill has already been sent')
      router.refresh()
    })
  }

  const q = query.trim().toLowerCase()
  const shown = bills.filter((b) => !q || [b.unitNumber, b.billedToName ?? '', b.number ?? '', b.building].some((v) => v.toLowerCase().includes(q)))
  // Bills that can still go out: issued, not sent yet, and with a number to send to
  const unsent = bills.filter((b) => b.status === 'ISSUED' && !!b.billedToMobile && !['SENT', 'SIMULATED', 'QUEUED'].includes(b.sendStatus)).length
  const noMobile = bills.filter((b) => !b.billedToMobile).length
  const queued = bills.filter((b) => b.sendStatus === 'QUEUED').length

  return (
    <>
      <PageHeader
        eyebrow={<StatusBadge kind="run" status={run.status} />}
        subtitle={`Bill date ${formatDate(run.billDate)} · due by ${formatDate(run.dueDate)}`}
        actions={
          <>
            <ButtonLink href="/billing"><ArrowLeft /> All bills</ButtonLink>
            {canBill && draft && (
              <>
                <Button onClick={remove} loading={busy === 'delete'} variant="ghost"><Trash2 /> Delete draft</Button>
                <Button onClick={recalculate} loading={busy === 'recalc'}><RefreshCw /> Work out again</Button>
                <Button variant="primary" onClick={issue} loading={busy === 'issue'}><CheckCheck /> Issue bills</Button>
              </>
            )}
            {canBill && !draft && (
              unsent > 0 || sending
                ? <Button variant="primary" onClick={() => sendAll(false)} loading={busy === 'send' || sending}><WhatsAppLogo /> {sending ? `Sending… ${bills.length - queued} of ${bills.length}` : `Send ${unsent} on WhatsApp`}</Button>
                : <Button onClick={() => sendAll(true)} loading={busy === 'send'}><Send /> Send all again</Button>
            )}
          </>
        }
      />
      {draft && <Alert variant="info" className="mb-4">These are drafts. Open a bill to add a one-off charge or correct it; Work out again after changing a bill head, a unit or a payment. Lines you typed are kept.</Alert>}
      {!draft && !whatsappLive && <Alert variant="info" className="mb-4">WhatsApp is in test mode: bills are marked sent but no message leaves. Add the Gupshup settings to send for real.</Alert>}
      {noMobile > 0 && <Alert variant="warning" className="mb-4">{noMobile} unit{noMobile === 1 ? ' has' : 's have'} no mobile number to send the bill to. Add one on the unit&apos;s page (owner or &quot;Bills to&quot;).</Alert>}

      <div className="grid grid-tiles gap-4 mb-4">
        <StatCard label="Bills" value={bills.length} />
        <StatCard label="Charges" value={formatPaise(sum(bills, 'chargesPaise'))} />
        <StatCard label="Interest" value={formatPaise(sum(bills, 'interestPaise'))} />
        <StatCard label="Total payable" value={formatPaise(sum(bills, 'totalDuePaise'))} note={`with ${formatPaise(sum(bills, 'previousBalancePaise'))} brought forward`} />
      </div>

      <div className="toolbar">
        <Input type="search" className="search-input" aria-label="Search bills" placeholder="Unit, member or bill no." value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <Card flush>
        <Table stack>
          <thead><tr><th>Unit</th><th>Bill no.</th><th>Billed to</th><th className="text-right">Charges</th><th className="text-right">Interest</th><th className="text-right">Brought forward</th><th className="text-right">Total</th>{!draft && <th>WhatsApp</th>}</tr></thead>
          <tbody>
            {shown.length === 0 && <EmptyRow colSpan={draft ? 7 : 8}>No bills match</EmptyRow>}
            {shown.map((b) => (
              <tr key={b.id} className="row-link" onClick={() => setOpen(b)}>
                <Td label="Unit" lead><button type="button" className="link-button font-semibold" onClick={(e) => { e.stopPropagation(); setOpen(b) }}>{b.unitNumber}</button> <span className="text-xs text-muted">{b.building}</span></Td>
                <Td label="Bill no." className="nowrap">{b.number ?? <span className="text-muted">Draft</span>}</Td>
                <Td label="Billed to">{b.billedToName ?? '—'}{!b.billedToMobile && <span className="text-xs text-warning"> · no mobile</span>}</Td>
                <Td label="Charges" className="text-right amount">{formatPaise(b.chargesPaise)}</Td>
                <Td label="Interest" className="text-right amount">{b.interestPaise ? formatPaise(b.interestPaise) : '—'}</Td>
                <Td label="Brought forward" className={cn('text-right amount', b.previousBalancePaise < 0 && 'amount-credit')}>{b.previousBalancePaise ? formatPaise(b.previousBalancePaise) : '—'}</Td>
                <Td label="Total" className="text-right amount font-semibold">{formatPaise(b.totalDuePaise)}</Td>
                {!draft && <Td label="WhatsApp"><StatusBadge kind="send" status={b.sendStatus} /></Td>}
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      {open && <BillModal bill={open} draft={draft && canBill} canSend={!draft && canBill} heads={heads} run={run} onClose={() => setOpen(null)} />}
    </>
  )
}

/** One bill: its lines (editable while a draft), the PDF, and sending it on its own. */
function BillModal({ bill, draft, canSend, heads, run, onClose }: { bill: BillRow; draft: boolean; canSend: boolean; heads: { id: string; name: string; method: string }[]; run: Run; onClose: () => void }) {
  const router = useRouter()
  const toast = useToast()
  const [lines, setLines] = useState(() => bill.lines.map((l) => ({ ...l, amount: String(l.amountPaise / 100) })))
  const [adding, setAdding] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const charges = lines.reduce((s, l) => s + Math.round((Number(l.amount) || 0) * 100), 0)
  const total = bill.previousBalancePaise + bill.interestPaise + charges
  const changed = JSON.stringify(lines.map((l) => [l.name, Math.round((Number(l.amount) || 0) * 100)])) !== JSON.stringify(bill.lines.map((l) => [l.name, l.amountPaise]))

  const addLine = (value: string) => {
    if (!value) return
    const head = heads.find((h) => h.id === value)
    setLines((o) => [...o, { headId: head?.id ?? null, name: head?.name ?? '', amount: '', amountPaise: 0, basis: null }])
    setAdding('')
  }

  async function save() {
    setBusy(true); setError('')
    try {
      await fetchJson(`/api/bills/${bill.id}/lines`, jsonRequest('PUT', { lines: lines.map((l) => ({ headId: l.headId, name: l.name, amount: l.amount || 0, basis: l.basis })) }))
      toast.success(`Bill for ${bill.unitNumber} saved`)
      router.refresh()
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function send() {
    setBusy(true); setError('')
    try {
      const res = await fetchJson<{ data: { status: string } }>(`/api/bills/${bill.id}/send`, { method: 'POST' })
      if (res.data.status === 'NO_MOBILE') setError(`Add a mobile number for ${bill.unitNumber} first`)
      else if (res.data.status === 'FAILED') setError('WhatsApp did not accept the message. Try again in a few minutes')
      else { toast.success(`Bill sent to ${bill.billedToName ?? bill.unitNumber}`); router.refresh(); onClose() }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={`${bill.unitNumber} · ${run.label}`}
      subtitle={[bill.number ? `Bill ${bill.number}` : 'Draft', bill.billedToName, bill.billedToMobile ? formatPhone(bill.billedToMobile) : null].filter(Boolean).join(' · ')}
      onClose={onClose}
      dismissible={!busy}
      size="lg"
      footer={
        <>
          <ButtonLink href={`/api/bills/${bill.id}/pdf`} target="_blank" rel="noreferrer"><FileText /> {draft ? 'Preview PDF' : 'Open PDF'}</ButtonLink>
          {canSend && <Button variant="primary" onClick={send} loading={busy} disabled={!bill.billedToMobile}><WhatsAppLogo /> Send on WhatsApp</Button>}
          {draft && <Button variant="primary" onClick={save} loading={busy} disabled={!changed}>Save bill</Button>}
        </>
      }
    >
      {error && <Alert variant="danger" className="mb-3">{error}</Alert>}
      <ul className="bill-lines">
        {lines.map((l, i) => (
          <li key={i}>
            {draft ? (
              <>
                <span className="flex-1"><Input aria-label="Line" value={l.name} onChange={(e) => setLines((o) => o.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} /></span>
                <span className="flex gap-1 items-center">
                  <Input aria-label={`Amount of ${l.name}`} className="amount-input" type="number" step="any" inputMode="decimal" value={l.amount} onChange={(e) => setLines((o) => o.map((x, k) => (k === i ? { ...x, amount: e.target.value } : x)))} />
                  <Button size="sm" variant="ghost" icon aria-label={`Remove ${l.name}`} onClick={() => setLines((o) => o.filter((_, k) => k !== i))}><Trash2 /></Button>
                </span>
              </>
            ) : (
              <><span>{l.name}{l.basis && <span className="bill-line-basis">{l.basis}</span>}</span><span>{formatPaise(l.amountPaise)}</span></>
            )}
          </li>
        ))}
        {draft && (
          <li>
            <Select aria-label="Add a line" value={adding} onChange={(e) => addLine(e.target.value)}>
              <option value="">+ Add a line …</option>
              {heads.filter((h) => !lines.some((l) => l.headId === h.id)).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
              <option value="free">Another charge (type its name)</option>
            </Select>
            <span />
          </li>
        )}
        <li className="bill-lines-total"><span>Charges for {run.label}</span><span>{formatPaise(charges)}</span></li>
        {bill.interestPaise !== 0 && <li><span>Interest on late payment</span><span>{formatPaise(bill.interestPaise)}</span></li>}
        {bill.previousBalancePaise !== 0 && <li><span>{bill.previousBalancePaise > 0 ? 'Unpaid dues brought forward' : 'Paid in advance'}</span><span className={bill.previousBalancePaise < 0 ? 'amount-credit' : undefined}>{formatPaise(bill.previousBalancePaise)}</span></li>}
        <li className={cn('bill-lines-total', total > 0 && 'is-due')}><span>Total payable by {formatDate(run.dueDate)}</span><span>{formatPaise(total)}</span></li>
      </ul>
      {draft && <p className="text-xs text-muted mt-2">A waiver or discount is a line with a minus amount. <Link href={`/units/${bill.unitId}`}>Open the unit</Link> to change its area, occupancy or mobile.</p>}
      {!draft && <p className="text-xs text-muted mt-2"><Link href={`/units/${bill.unitId}?tab=ledger`}>See {bill.unitNumber}&apos;s account</Link></p>}
    </Modal>
  )
}
