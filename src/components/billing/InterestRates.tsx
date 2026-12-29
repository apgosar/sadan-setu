'use client'

import { Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Button, Card, CardHeader, TextField, useConfirm, useToast } from '@/components/ui'
import { interestOn, MAX_RATE } from '@/lib/billing/interest'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { formatDate } from '@/lib/format'

export interface RateRow { id: string; fromDate: string; ratePercent: number; graceDays: number }

const EMPTY = { fromDate: '', ratePercent: '', graceDays: '0' }

/**
 * The society's interest rates with the date each starts. `billedTo` is the date of the last issued bills: interest up
 * to then is already charged, so those rates are fixed.
 */
export default function InterestRates({ rates, capFrom, billedTo }: { rates: RateRow[]; capFrom: string; billedTo: string | null }) {
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()
  const [v, setV] = useState(EMPTY)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setV((o) => ({ ...o, [k]: e.target.value }))
  // Dates as yyyy-mm-dd compare as text
  const overLimit = rates.filter((r, i) => r.ratePercent > MAX_RATE && (rates[i + 1]?.fromDate ?? '9999') > capFrom)
  const today = interestOn({ terms: rates, capFrom }, new Date())

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true); setError('')
    try {
      await fetchJson('/api/billing/interest', jsonRequest('POST', v))
      toast.success('Interest rate saved')
      setV(EMPTY)
      router.refresh()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function remove(r: RateRow) {
    if (!(await confirm({ title: `Remove the rate from ${formatDate(r.fromDate)}?`, message: 'The rate before it, if there is one, carries on instead.', confirmLabel: 'Remove', danger: true }))) return
    try {
      await fetchJson(`/api/billing/interest/${r.id}`, { method: 'DELETE' })
      toast.success('Interest rate removed')
      router.refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <Card className="p-5">
      <CardHeader title="Interest on late dues" />
      <p className="text-sm text-muted mb-3">Simple interest a year, at the rate fixed by the general body. A new rate counts only from its date: earlier interest stays as it was.</p>
      {rates.length === 0 && <Alert variant="info" className="mb-3">No interest is charged until you add a rate</Alert>}
      {overLimit.length > 0 && (
        <Alert variant="warning" className="mb-3">{`From ${formatDate(capFrom)} interest is worked out at ${MAX_RATE}%, the limit in the Maharashtra Rules of June 2026, although a higher rate was entered`}</Alert>
      )}
      {rates.length > 0 && (
        <ul className="doc-list mb-4">
          {rates.map((r) => (
            <li key={r.id} className="doc-row">
              <span className="min-w-0">
                <span className="doc-title">{r.ratePercent}% a year</span>
                <span className="doc-meta">From {formatDate(r.fromDate)}{r.graceDays ? ` · ${r.graceDays} grace days` : ''}</span>
              </span>
              {(!billedTo || r.fromDate > billedTo) && <Button size="sm" variant="ghost" icon aria-label={`Remove the rate from ${formatDate(r.fromDate)}`} onClick={() => remove(r)}><Trash2 /></Button>}
            </li>
          ))}
        </ul>
      )}
      {rates.length > 0 && <p className="text-sm mb-3">Charged today: <strong>{today.ratePercent}% a year</strong></p>}
      <form onSubmit={submit} className="form-grid">
        {error && <div className="form-span-all"><Alert variant="danger">{error}</Alert></div>}
        <TextField label="Interest a year (%)" type="number" step="any" min={0} required value={v.ratePercent} onChange={set('ratePercent')} hint={`At most ${MAX_RATE}% from ${formatDate(capFrom)}`} />
        <TextField label="Starts on" type="date" required value={v.fromDate} onChange={set('fromDate')} hint={billedTo ? `After ${formatDate(billedTo)}, the date of the last bills` : 'For old dues, the date they were owed from'} />
        <TextField label="Grace days" type="number" min={0} value={v.graceDays} onChange={set('graceDays')} hint="After the due date, before interest starts" />
        <div className="form-span-all"><Button type="submit" variant="primary" loading={saving}>Add rate</Button></div>
      </form>
    </Card>
  )
}
