'use client'

import Link from 'next/link'
import { Camera, CircleCheck, FileText, Sparkles, Upload } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, AmountInWords, Button, ButtonLink, Card, CardHeader, CheckboxField, Input, SelectField, Spinner, TextareaField, TextField, WhatsAppLogo, cn, useConfirm, useToast } from '@/components/ui'
import { ApiError, errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { formatDate, formatPaise } from '@/lib/format'
import { isoDay } from '@/lib/billing/periods'
import { PAYMENT_MODES, referenceLabel } from '@/lib/status'

interface UnitOption { id: string; label: string; name: string; hasMobile: boolean; balancePaise: number }
interface Reading { amount: number | null; date: string | null; mode: string | null; reference: string | null; bankName: string | null; payerName: string | null; payeeName: string | null; status: string | null; confidence: number | null }
interface ReadResult {
  proofKey: string; proofMimeType: string; reading: Reading | null; readingAvailable: boolean
  suggestions: { unitId: string; reason: string }[]
  duplicate: { receiptNo: string | null; amountPaise: number; paidOn: string; unit: { unitNumber: string } } | null
}

const EMPTY = { unitId: '', amount: '', paidOn: isoDay(new Date()), mode: 'UPI', reference: '', bankName: '', payerName: '', chequeDate: '', notes: '' }

/**
 * Recording a payment. A photo of the UPI screenshot or cheque is read first (when Gemini is set up) and fills in the
 * form; the treasurer checks every field and saves. The photo is kept with the payment. A receipt can go out on
 * WhatsApp straight away.
 */
export default function RecordPayment({ units, initialUnitId, readingAvailable }: { units: UnitOption[]; initialUnitId: string; readingAvailable: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()
  const [v, setV] = useState({ ...EMPTY, unitId: initialUnitId })
  const [unitQuery, setUnitQuery] = useState('')
  const [proof, setProof] = useState<ReadResult | null>(null)
  const [preview, setPreview] = useState<{ url: string; pdf: boolean } | null>(null)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [sendReceipt, setSendReceipt] = useState(true)
  const [saved, setSaved] = useState<{ id: string; receiptNo: string; unit: string; amountPaise: number; sent: string | null } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const set = (k: keyof typeof EMPTY, value: string) => setV((o) => ({ ...o, [k]: value }))

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url) }, [preview])

  const unit = units.find((u) => u.id === v.unitId)
  const q = unitQuery.trim().toLowerCase()
  const options = units.filter((u) => !q || u.id === v.unitId || u.label.toLowerCase().includes(q) || u.name.toLowerCase().includes(q))

  async function read(file: File | undefined) {
    if (!file) return
    setReading(true); setError('')
    setPreview({ url: URL.createObjectURL(file), pdf: file.type === 'application/pdf' })
    const form = new FormData()
    form.set('file', file)
    try {
      const res = await fetchJson<{ data: ReadResult }>('/api/payments/read', { method: 'POST', body: form })
      const r = res.data
      setProof(r)
      if (r.reading) {
        const x = r.reading
        setV((o) => ({
          ...o,
          amount: x.amount != null ? String(x.amount) : o.amount,
          paidOn: x.date ?? o.paidOn,
          mode: x.mode ?? o.mode,
          reference: x.reference ?? o.reference,
          bankName: x.bankName ?? o.bankName,
          payerName: x.payerName ?? o.payerName,
          chequeDate: x.mode === 'CHEQUE' && x.date ? x.date : o.chequeDate,
          unitId: o.unitId || (r.suggestions.length === 1 ? r.suggestions[0].unitId : ''),
        }))
      }
    } catch (err) {
      setError(errorMessage(err))
      setPreview(null)
    } finally {
      setReading(false)
      if (fileInput.current) fileInput.current.value = ''
      if (cameraInput.current) cameraInput.current.value = ''
    }
  }

  async function submit(e: FormEvent, allowDuplicate = false) {
    e.preventDefault()
    setSaving(true); setError('')
    try {
      const body = {
        ...v, chequeDate: v.mode === 'CHEQUE' && v.chequeDate ? v.chequeDate : null,
        proofKey: proof?.proofKey ?? null, proofMimeType: proof?.proofMimeType ?? null, reading: proof?.reading ?? null, allowDuplicate,
      }
      const res = await fetchJson<{ data: { id: string; receiptNo: string; amountPaise: number } }>('/api/payments', jsonRequest('POST', body))
      let sent: string | null = null
      if (sendReceipt && unit?.hasMobile) {
        try {
          const s = await fetchJson<{ data: { status: string } }>(`/api/payments/${res.data.id}/send`, { method: 'POST' })
          sent = s.data.status
        } catch (err) {
          toast.error(`Payment saved, but the receipt was not sent: ${errorMessage(err)}`)
        }
      }
      setSaved({ id: res.data.id, receiptNo: res.data.receiptNo, unit: unit?.label ?? '', amountPaise: res.data.amountPaise, sent })
      toast.success(`Payment recorded, receipt ${res.data.receiptNo}`)
      router.refresh()
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setSaving(false)
        if (await confirm({ title: 'Already recorded?', message: err.message, confirmLabel: 'Save anyway' })) return submit(e, true)
        return
      }
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  function another() {
    setSaved(null); setProof(null); setPreview(null); setError(''); setUnitQuery('')
    setV({ ...EMPTY })
  }

  if (saved) {
    return (
      <Card className="p-5">
        <div className="text-center">
          <CircleCheck className="text-success" aria-hidden="true" />
          <h2 className="mt-2">{formatPaise(saved.amountPaise)} recorded</h2>
          <p className="text-secondary">Receipt {saved.receiptNo} · {saved.unit}{saved.sent ? ` · receipt ${saved.sent === 'SIMULATED' ? 'sent (test mode)' : 'sent on WhatsApp'}` : ''}</p>
          <div className="flex gap-2 justify-center wrap mt-4">
            <Button variant="primary" onClick={another}><Camera /> Record another</Button>
            <ButtonLink href={`/api/payments/${saved.id}/receipt`} target="_blank" rel="noreferrer"><FileText /> Open receipt</ButtonLink>
            <ButtonLink href="/payments">All payments</ButtonLink>
          </div>
        </div>
      </Card>
    )
  }

  const r = proof?.reading
  return (
    <div className="payment-entry">
      <Card className="p-5">
        <CardHeader title="Photo of the payment" />
        <p className="text-sm text-muted mb-3">
          A UPI screenshot, a bank transfer confirmation or the cheque. {readingAvailable ? 'It is read for you; check what it fills in.' : 'It is kept with the payment as proof.'}
        </p>
        <div className="flex gap-2 wrap mb-3">
          <Button variant="primary" onClick={() => cameraInput.current?.click()} loading={reading}><Camera /> Take photo</Button>
          <Button onClick={() => fileInput.current?.click()} loading={reading}><Upload /> Choose file</Button>
        </div>
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => read(e.target.files?.[0])} />
        <input ref={fileInput} type="file" accept="image/*,application/pdf" hidden onChange={(e) => read(e.target.files?.[0])} />
        {reading && <p className="text-sm text-muted flex items-center gap-2"><Spinner /> Reading the photo…</p>}
        {preview && !preview.pdf && (
          // eslint-disable-next-line @next/next/no-img-element -- a local preview of the chosen file (blob: URL)
          <img src={preview.url} alt="The payment photo" className="proof-preview" />
        )}
        {preview?.pdf && <p className="text-sm"><FileText aria-hidden="true" /> PDF attached</p>}
        {proof && !reading && (
          <div className="mt-3 grid gap-2">
            {r ? (
              <Alert variant={r.status === 'FAILED' ? 'danger' : (r.confidence ?? 0) < 0.7 ? 'warning' : 'success'} noScroll>
                {r.status === 'FAILED' ? 'The screen shows this payment as failed. Do not record it unless the money has reached the society\'s account' :
                  r.status === 'PENDING' ? 'The screen shows this payment as pending. Check the bank statement before recording it' :
                  <><Sparkles aria-hidden="true" /> Read from the photo{r.payeeName ? `, paid to ${r.payeeName}` : ''}. Check every field before saving{(r.confidence ?? 1) < 0.7 ? ': parts were hard to read' : ''}</>}
              </Alert>
            ) : (
              <Alert variant="info" noScroll>{proof.readingAvailable ? 'The photo could not be read. Fill in the details below; the photo is kept with the payment' : 'Photo kept. Fill in the details below'}</Alert>
            )}
            {proof.duplicate && (
              <Alert variant="warning" noScroll>{`This reference is already recorded: ${formatPaise(proof.duplicate.amountPaise)} from ${proof.duplicate.unit.unitNumber} on ${formatDate(proof.duplicate.paidOn)}${proof.duplicate.receiptNo ? `, receipt ${proof.duplicate.receiptNo}` : ''}`}</Alert>
            )}
          </div>
        )}
      </Card>

      <Card className="p-5">
        <CardHeader title="Payment" />
        <form onSubmit={(e) => submit(e)} className="form-grid">
          {error && <div className="form-span-all"><Alert variant="danger">{error}</Alert></div>}
          {proof && proof.suggestions.length > 0 && !v.unitId && (
            <div className="form-span-all">
              <div className="label-caps mb-2">Paid by?</div>
              <div className="suggestion-list">
                {proof.suggestions.map((s) => {
                  const u = units.find((x) => x.id === s.unitId)
                  return u ? <Button key={s.unitId} size="sm" onClick={() => set('unitId', s.unitId)} title={s.reason}>{u.label}: {u.name}</Button> : null
                })}
              </div>
            </div>
          )}
          <div className="form-span-all">
            <Input type="search" aria-label="Find the unit" placeholder="Find the unit: number or name" value={unitQuery} onChange={(e) => setUnitQuery(e.target.value)} className="mb-2" />
            <SelectField label="Unit" required value={v.unitId} onChange={(e) => set('unitId', e.target.value)}
              hint={unit ? `${unit.name || 'No owner recorded'} · ${unit.balancePaise > 0 ? `owes ${formatPaise(unit.balancePaise)}` : unit.balancePaise < 0 ? `${formatPaise(-unit.balancePaise)} paid in advance` : 'nothing due'}` : undefined}>
              <option value="">Choose the unit ({options.length})</option>
              {options.map((u) => <option key={u.id} value={u.id}>{u.label}{u.name ? ` · ${u.name}` : ''}</option>)}
            </SelectField>
          </div>
          <div>
            <TextField label="Amount (₹)" required type="number" step="any" min={0} inputMode="decimal" value={v.amount} onChange={(e) => set('amount', e.target.value)} />
            <AmountInWords value={v.amount} />
          </div>
          <TextField label="Date of payment" required type="date" max={isoDay(new Date())} value={v.paidOn} onChange={(e) => set('paidOn', e.target.value)} />
          <SelectField label="Paid by" value={v.mode} onChange={(e) => set('mode', e.target.value)}>
            {PAYMENT_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </SelectField>
          <TextField label={referenceLabel(v.mode)} required={v.mode !== 'CASH' && v.mode !== 'OTHER'} value={v.reference} onChange={(e) => set('reference', e.target.value)} />
          {v.mode === 'CHEQUE' && <TextField label="Cheque date" type="date" value={v.chequeDate} onChange={(e) => set('chequeDate', e.target.value)} />}
          <TextField label={v.mode === 'CHEQUE' ? 'Drawn on (bank)' : 'Bank'} value={v.bankName} onChange={(e) => set('bankName', e.target.value)} />
          <TextField label="Paid by (name)" value={v.payerName} onChange={(e) => set('payerName', e.target.value)} wrapperClassName={cn(v.mode === 'CHEQUE' && 'form-span-all')} hint="Printed on the receipt; blank = the member's name" />
          <TextareaField label="Notes" rows={2} value={v.notes} onChange={(e) => set('notes', e.target.value)} wrapperClassName="form-span-all" />
          <div className="form-span-all">
            <CheckboxField label={<span className="flex items-center gap-1"><WhatsAppLogo /> Send the receipt on WhatsApp</span>} checked={sendReceipt && !!unit?.hasMobile} disabled={!unit?.hasMobile}
              hint={unit && !unit.hasMobile ? 'This unit has no mobile number' : undefined} onChange={(e) => setSendReceipt(e.target.checked)} />
          </div>
          <div className="form-span-all flex gap-2 wrap">
            <Button type="submit" variant="primary" loading={saving}>Save payment</Button>
            <ButtonLink href="/payments">Cancel</ButtonLink>
          </div>
          <p className="form-span-all text-xs text-muted">A payment pays the oldest dues first, interest before charges. <Link href="/dues">See who owes</Link></p>
        </form>
      </Card>
    </div>
  )
}
