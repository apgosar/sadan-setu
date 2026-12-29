'use client'

import { Plus, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { Alert, Button, ButtonLink, Card, FilterChips, SelectField, TextField, useToast } from '@/components/ui'
import { ACCOUNT_TYPE_NAMES, ACCOUNT_TYPES } from '@/lib/accounts/chart'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { formatPaise } from '@/lib/format'
import { toPaise } from '@/lib/money'
import { VOUCHER_KINDS, type VoucherKind } from '@/lib/status'

interface Account { id: string; name: string; type: string; moneyKind: string | null }
export interface FromBank { id: string; date: string; amountPaise: number; narration: string; reference: string }
/** Payments and receipts: `amount` on the voucher's own side. Adjustments: `amount` is the debit and `credit` the credit */
interface Line { key: number; accountId: string; amount: string; credit: string }

const num = (v: string) => (v.trim() && Number.isFinite(Number(v)) ? toPaise(v) : 0)

/** A voucher in the words of the person writing it (paid from, spent on); debits and credits are worked out from that. */
export default function VoucherForm({ accounts, today, bank }: { accounts: Account[]; today: string; bank: FromBank | null }) {
  const router = useRouter()
  const toast = useToast()
  const money = accounts.filter((a) => a.moneyKind)
  const firstBank = money.find((a) => a.moneyKind === 'BANK')?.id ?? ''
  const [kind, setKind] = useState<VoucherKind>(bank && bank.amountPaise > 0 ? 'RECEIPT' : 'PAYMENT')
  const [v, setV] = useState({ voucherDate: bank?.date ?? today, party: '', reference: bank?.reference ?? '', narration: '', money: firstBank, to: '', total: bank ? String(Math.abs(bank.amountPaise) / 100) : '' })
  const [lines, setLines] = useState<Line[]>([{ key: 1, accountId: '', amount: bank ? String(Math.abs(bank.amountPaise) / 100) : '', credit: '' }])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((o) => ({ ...o, [k]: e.target.value }))
  const setLine = (key: number, change: Partial<Line>) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...change } : l)))
  const addLine = () => setLines((all) => [...all, { key: Math.max(0, ...all.map((l) => l.key)) + 1, accountId: '', amount: '', credit: '' }])
  const choose = (k: VoucherKind) => { setKind(k); setError(''); if (k === 'JOURNAL' && lines.length < 2) addLine() }

  const journal = kind === 'JOURNAL'
  const total = lines.reduce((s, l) => s + num(l.amount), 0)
  const credits = lines.reduce((s, l) => s + num(l.credit), 0)

  /** Rupees on each side; a minus amount goes to the other side */
  function entry() {
    const at = (accountId: string, debitPaise: number) => ({ accountId, debit: debitPaise > 0 ? debitPaise / 100 : 0, credit: debitPaise < 0 ? -debitPaise / 100 : 0 })
    if (kind === 'CONTRA') return [at(v.to, num(v.total)), at(v.money, -num(v.total))]
    if (journal) return lines.map((l) => ({ accountId: l.accountId, debit: num(l.amount) / 100, credit: num(l.credit) / 100 }))
    const sign = kind === 'PAYMENT' ? 1 : -1
    return [...lines.map((l) => at(l.accountId, sign * num(l.amount))), at(v.money, -sign * total)]
  }
  async function submit(ev: FormEvent) {
    ev.preventDefault()
    setSaving(true); setError('')
    try {
      const { data } = await fetchJson<{ data: { id: string; number: string } }>('/api/vouchers', jsonRequest('POST', { kind, voucherDate: v.voucherDate, party: v.party, reference: v.reference, narration: v.narration, lines: entry(), bankEntryId: bank?.id }))
      toast.success(`Voucher ${data.number} saved`)
      router.push(`/vouchers/${data.id}`)
      router.refresh()
    } catch (err) {
      setError(errorMessage(err))
      setSaving(false)
    }
  }

  const options = (list: Account[]) => ACCOUNT_TYPES.map((t) => ({ t, of: list.filter((a) => a.type === t.value) })).filter((g) => g.of.length).map((g) => (
    <optgroup key={g.t.value} label={ACCOUNT_TYPE_NAMES[g.t.value]}>{g.of.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</optgroup>
  ))
  const others = accounts.filter((a) => !a.moneyKind)
  const kinds = VOUCHER_KINDS.filter((k) => !bank || (k.value !== 'JOURNAL' && k.value !== (bank.amountPaise > 0 ? 'PAYMENT' : 'RECEIPT')))
  const moneyOptions = (list = money) => list.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)

  return (
    <form onSubmit={submit}>
      <div className="toolbar"><FilterChips<VoucherKind> label="Kind" value={kind} onChange={choose} options={kinds.map((k) => ({ value: k.value, label: k.label }))} /></div>
      {error && <Alert variant="danger" className="mb-4">{error}</Alert>}
      {bank && <Alert variant="info" className="mb-4">From the bank statement: {bank.narration}</Alert>}
      <Card className="p-5 mb-4">
        <div className="form-grid">
          <TextField label="Date" type="date" required max={today} value={v.voucherDate} onChange={set('voucherDate')} />
          {!journal && kind !== 'CONTRA' && <TextField label={kind === 'PAYMENT' ? 'Paid to' : 'Received from'} value={v.party} onChange={set('party')} />}
          {!journal && <SelectField label={kind === 'RECEIPT' ? 'Received in' : kind === 'CONTRA' ? 'From' : 'Paid from'} required value={v.money} onChange={set('money')}>{moneyOptions()}</SelectField>}
          {kind === 'CONTRA' && (
            <>
              <SelectField label="To" required value={v.to} onChange={set('to')}><option value="">Choose</option>{moneyOptions(money.filter((a) => a.id !== v.money))}</SelectField>
              <TextField label="Amount (₹)" type="number" inputMode="decimal" step="0.01" min="0.01" required value={v.total} onChange={set('total')} />
            </>
          )}
          {!journal && <TextField label="Cheque number or UTR" value={v.reference} onChange={set('reference')} />}
          <TextField label="What it is for" required value={v.narration} onChange={set('narration')} wrapperClassName="form-span-all" placeholder={kind === 'PAYMENT' ? 'Security guards, December' : undefined} />
        </div>
      </Card>
      {kind !== 'CONTRA' && (
        <Card className="p-5 mb-4">
          {lines.map((l) => (
            <div key={l.key} className="voucher-line">
              <SelectField label={journal ? 'Account' : kind === 'PAYMENT' ? 'Spent on' : 'Received for'} required value={l.accountId} onChange={(e) => setLine(l.key, { accountId: e.target.value })}><option value="">Choose the account</option>{options(others)}</SelectField>
              <TextField label={journal ? 'Debit (₹)' : 'Amount (₹)'} type="number" inputMode="decimal" step="0.01" min={journal ? '0' : undefined} required={!journal} value={l.amount} onChange={(e) => setLine(l.key, { amount: e.target.value, ...(journal && e.target.value ? { credit: '' } : {}) })} />
              {journal && <TextField label="Credit (₹)" type="number" inputMode="decimal" step="0.01" min="0" value={l.credit} onChange={(e) => setLine(l.key, { credit: e.target.value, ...(e.target.value ? { amount: '' } : {}) })} />}
              {lines.length > (journal ? 2 : 1) && <Button variant="ghost" icon aria-label="Remove this line" onClick={() => setLines((all) => all.filter((x) => x.key !== l.key))}><Trash2 /></Button>}
            </div>
          ))}
          <div className="flex justify-between items-center gap-3 wrap">
            <Button size="sm" onClick={addLine}><Plus /> Add line</Button>
            {journal
              ? <span className="font-semibold">{total === credits ? `Total ${formatPaise(total)}` : `Debits and credits differ by ${formatPaise(Math.abs(total - credits))}`}</span>
              : <span className="font-semibold">{kind === 'PAYMENT' ? 'Paid' : 'Received'}: {formatPaise(total)}</span>}
          </div>
          {!journal && <p className="text-xs text-muted mt-3">{kind === 'PAYMENT' ? 'For tax held back, add a line for TDS payable with a minus amount.' : 'For tax the payer held back, add a line for TDS receivable with a minus amount.'}</p>}
        </Card>
      )}
      <div className="flex gap-2 justify-end">
        <ButtonLink href={bank ? '/bank' : '/vouchers'}>Cancel</ButtonLink>
        <Button type="submit" variant="primary" loading={saving}>Save voucher</Button>
      </div>
    </form>
  )
}
