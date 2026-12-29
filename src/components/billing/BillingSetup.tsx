'use client'

import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Badge, Button, ButtonLink, Card, CardHeader, CheckboxField, EmptyRow, EmptyState, Modal, SelectField, Table, Td, TextareaField, TextField, useConfirm, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { formatPaise } from '@/lib/format'
import { AREA_BASES, computeLines, HEAD_METHODS, headMethodLabel, type BillableUnit, type Head } from '@/lib/billing/heads'
import { BILLING_CYCLES, cycleMonths } from '@/lib/billing/periods'
import { headPurpose, HEAD_PURPOSES, sharingWarnings } from '@/lib/billing/sharing-rules'
import InterestRates, { type RateRow } from './InterestRates'
import { categoryLabel, UNIT_CATEGORIES } from '@/lib/status'

type PreviewUnit = BillableUnit & { id: string; label: string }
interface Settings {
  billingCycle: string; billDueDays: number; interestCapFrom: string
  billPrefix: string; receiptPrefix: string; roundBills: boolean; billNote: string; openingBalanceDate: string
  autoReminders: boolean; reminderAfterDays: number; reminderEveryDays: number
}

const rupees = (paise: number | null | undefined) => (paise == null ? '' : String(paise / 100))

/** How a head's rate reads in the list. */
function rateText(h: Head, heads: Head[]) {
  switch (h.method) {
    case 'PER_SQFT': return `${formatPaise(h.ratePaise ?? 0)} per sq ft (${AREA_BASES.find((a) => a.value === h.areaBasis)?.label.toLowerCase() ?? 'carpet area'})`
    case 'FIXED': return `${formatPaise(h.ratePaise ?? 0)} per unit`
    case 'PER_PARKING_SLOT': return `${formatPaise(h.ratePaise ?? 0)} per slot`
    case 'BY_CATEGORY':
    case 'BY_CONFIGURATION': return Object.entries(h.rates ?? {}).map(([k, v]) => `${h.method === 'BY_CATEGORY' ? categoryLabel(k) : k} ${formatPaise(v)}`).join(', ')
    case 'PERCENT_OF_HEADS': return `${h.percent}% of ${h.baseHeadIds.map((id) => heads.find((x) => x.id === id)?.name).filter(Boolean).join(', ')}`
    default: return 'Typed on each bill'
  }
}

/** Bill heads (the charges on a bill) and the billing settings, with a sample bill worked out as the heads change. */
export default function BillingSetup({ heads, units, settings, rates, billedTo }: { heads: Head[]; units: PreviewUnit[]; settings: Settings; rates: RateRow[]; billedTo: string | null }) {
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()
  const [editing, setEditing] = useState<Head | 'new' | null>(null)
  const [sampleId, setSampleId] = useState(units[0]?.id ?? '')
  const sample = units.find((u) => u.id === sampleId)
  const months = cycleMonths(settings.billingCycle)
  const preview = sample ? computeLines(heads, sample, months, settings.roundBills) : null
  const warnings = heads.filter((h) => h.isActive).flatMap((h) => sharingWarnings(h, heads).map((text) => ({ key: `${h.id}-${text}`, name: h.name, text })))
  const unsorted = heads.filter((h) => h.isActive && !h.purpose)
  const configurations = useMemo(() => [...new Set(units.map((u) => u.configuration).filter(Boolean))].sort(), [units])

  async function remove(h: Head) {
    if (!(await confirm({ title: `Remove ${h.name}?`, message: 'If it is already on issued bills it is switched off instead, so those bills stay as they were.', confirmLabel: 'Remove', danger: true }))) return
    try {
      const res = await fetchJson<{ data: { switchedOff: boolean } }>(`/api/bill-heads/${h.id}`, { method: 'DELETE' })
      toast.success(res.data.switchedOff ? `${h.name} switched off` : `${h.name} removed`)
      router.refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function move(h: Head, direction: 'up' | 'down') {
    try {
      await fetchJson(`/api/bill-heads/${h.id}`, jsonRequest('PATCH', { direction }))
      router.refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <>
      <Card flush className="mb-4">
        <div className="card-intro">
          <CardHeader title="Bill heads" actions={<Button variant="primary" size="sm" onClick={() => setEditing('new')}><Plus /> Add bill head</Button>} />
          <p className="text-sm text-muted mb-3">The charges on every maintenance bill, in this order. Rates are per month; a {BILLING_CYCLES.find((c) => c.value === settings.billingCycle)?.label.split(' ')[0].toLowerCase()} bill charges {months} month{months === 1 ? '' : 's'}.</p>
          {warnings.length > 0 && (
            <Alert variant="warning" className="mb-3">
              Some charges are not shared the way the Maharashtra Rules of June 2026 say. Check with your auditor before the next bills.
              <ul className="alert-list">{warnings.map((w) => <li key={w.key}><strong>{w.name}:</strong> {w.text}</li>)}</ul>
            </Alert>
          )}
          {unsorted.length > 0 && <Alert variant="info" className="mb-3">{`Choose what these heads are for, so the app can check them against the 2026 Rules: ${unsorted.map((h) => h.name).join(', ')}`}</Alert>}
        </div>
        <Table stack>
          <thead><tr><th>Head</th><th>Worked out</th><th>Rate a month</th><th>Applies to</th><th /></tr></thead>
          <tbody>
            {heads.length === 0 && <EmptyRow colSpan={5}>No bill heads yet. Add service charges, sinking fund, repairs fund and the rest</EmptyRow>}
            {heads.map((h, i) => (
              <tr key={h.id}>
                <Td label="Head" lead className="font-semibold">{h.name} {!h.isActive && <Badge variant="muted">Off</Badge>}{h.purpose && !h.name.toLowerCase().includes(headPurpose(h.purpose)!.label.toLowerCase()) && <div className="text-xs text-muted">{headPurpose(h.purpose)!.label}</div>}</Td>
                <Td label="Worked out">{headMethodLabel(h.method)}</Td>
                <Td label="Rate a month">{rateText(h, heads)}</Td>
                <Td label="Applies to">{`${h.categories.length ? h.categories.map(categoryLabel).join(', ') : h.onlyTenanted ? 'Units' : 'All units'}${h.onlyTenanted ? ' given on rent' : ''}`}</Td>
                <Td label="">
                  <span className="flex gap-1">
                    <Button size="sm" variant="ghost" icon aria-label={`Move ${h.name} up`} disabled={i === 0} onClick={() => move(h, 'up')}><ArrowUp /></Button>
                    <Button size="sm" variant="ghost" icon aria-label={`Move ${h.name} down`} disabled={i === heads.length - 1} onClick={() => move(h, 'down')}><ArrowDown /></Button>
                    <Button size="sm" variant="ghost" icon aria-label={`Edit ${h.name}`} onClick={() => setEditing(h)}><Pencil /></Button>
                    <Button size="sm" variant="ghost" icon aria-label={`Remove ${h.name}`} onClick={() => remove(h)}><Trash2 /></Button>
                  </span>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      <div className="grid grid-2 gap-4">
        <Card className="p-5">
          <CardHeader title="Sample bill" />
          {units.length === 0 ? (
            <EmptyState dashed>Add the units to see a sample bill</EmptyState>
          ) : (
            <>
              <SelectField label="Unit" value={sampleId} onChange={(e) => setSampleId(e.target.value)}>
                {units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
              </SelectField>
              {sample && (
                <p className="text-sm text-muted mb-3">
                  {[categoryLabel(sample.category), sample.configuration, sample.carpetAreaSqft ? `${sample.carpetAreaSqft} sq ft carpet` : 'no carpet area', sample.occupancy === 'TENANTED' ? 'given on rent' : '', sample.parkingSlots ? `${sample.parkingSlots} parking slot${sample.parkingSlots === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ')}
                </p>
              )}
              {preview && (
                <>
                  {preview.problems.length > 0 && <Alert variant="warning">{preview.problems.join('. ')}</Alert>}
                  <ul className="bill-lines">
                    {preview.lines.map((l) => <li key={l.headId}><span>{l.name}<span className="bill-line-basis">{l.basis}</span></span><span>{formatPaise(l.amountPaise)}</span></li>)}
                    <li className="bill-lines-total"><span>For {months === 1 ? 'one month' : `${months} months`}</span><span>{formatPaise(preview.lines.reduce((s, l) => s + l.amountPaise, 0))}</span></li>
                  </ul>
                  <p className="text-xs text-muted mt-2">Interest and unpaid dues are added on the real bill.</p>
                </>
              )}
            </>
          )}
        </Card>
        <InterestRates rates={rates} capFrom={settings.interestCapFrom} billedTo={billedTo} />
        <SettingsForm settings={settings} />
      </div>

      {editing && (
        <HeadForm head={editing === 'new' ? null : editing} heads={heads} configurations={configurations} units={units} months={months}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); router.refresh() }} />
      )}
    </>
  )
}

function SettingsForm({ settings }: { settings: Settings }) {
  const router = useRouter()
  const toast = useToast()
  const [v, setV] = useState(settings)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const set = <K extends keyof Settings>(k: K, value: Settings[K]) => setV((o) => ({ ...o, [k]: value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true); setError('')
    try {
      await fetchJson('/api/billing/settings', jsonRequest('PUT', v))
      toast.success('Billing settings saved')
      router.refresh()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="p-5">
      <CardHeader title="Billing settings" />
      <form onSubmit={submit} className="form-grid">
        {error && <div className="form-span-all"><Alert variant="danger">{error}</Alert></div>}
        <SelectField label="Bills are made" value={v.billingCycle} onChange={(e) => set('billingCycle', e.target.value)} wrapperClassName="form-span-all">
          {BILLING_CYCLES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </SelectField>
        <TextField label="Days to pay" type="number" min={0} value={String(v.billDueDays)} onChange={(e) => set('billDueDays', Number(e.target.value))} hint="Due date = bill date + these days" />
        <TextField label="12% limit starts on" type="date" required min="2026-06-18" value={v.interestCapFrom} onChange={(e) => set('interestCapFrom', e.target.value)} hint="The most interest a year under the 2026 Rules, published on 22/06/2026 without a start date: ask your auditor" />
        <TextField label="Old dues owed from" type="date" value={v.openingBalanceDate} onChange={(e) => set('openingBalanceDate', e.target.value)} hint="Interest on old dues runs from here; blank = the first bill date" />
        <TextField label="Bill number prefix" value={v.billPrefix} onChange={(e) => set('billPrefix', e.target.value)} hint={`${v.billPrefix || 'B'}/26-27/0001`} />
        <TextField label="Receipt number prefix" value={v.receiptPrefix} onChange={(e) => set('receiptPrefix', e.target.value)} hint={`${v.receiptPrefix || 'R'}/26-27/0001`} />
        <div className="form-span-all"><CheckboxField label="Round each charge to whole rupees" checked={v.roundBills} onChange={(e) => set('roundBills', e.target.checked)} /></div>
        <TextareaField label="Note printed on every bill" rows={3} value={v.billNote} onChange={(e) => set('billNote', e.target.value)} wrapperClassName="form-span-all" hint="Payment instructions, office hours, cheque in favour of …" />
        <div className="form-span-all"><CheckboxField label="Remind units with overdue dues on WhatsApp by itself, every morning" checked={v.autoReminders} onChange={(e) => set('autoReminders', e.target.checked)} hint="You can also send reminders yourself from the Dues page" /></div>
        {v.autoReminders && (
          <>
            <TextField label="First reminder" type="number" min={1} max={90} value={String(v.reminderAfterDays)} onChange={(e) => set('reminderAfterDays', Number(e.target.value))} hint="Days after the due date" />
            <TextField label="Then again every" type="number" min={7} max={90} value={String(v.reminderEveryDays)} onChange={(e) => set('reminderEveryDays', Number(e.target.value))} hint="Days between two reminders" />
          </>
        )}
        <div className="form-span-all flex gap-2 wrap">
          <Button type="submit" variant="primary" loading={saving}>Save settings</Button>
          <ButtonLink href="/setup">Bank and UPI details on the bill</ButtonLink>
        </div>
      </form>
    </Card>
  )
}

interface HeadValues {
  name: string; purpose: string; method: string; rate: string; areaBasis: string; rates: Record<string, string>; percent: string
  baseHeadIds: string[]; categories: string[]; onlyTenanted: boolean; isActive: boolean
}

function HeadForm({ head, heads, configurations, units, months, onClose, onSaved }: { head: Head | null; heads: Head[]; configurations: string[]; units: PreviewUnit[]; months: number; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [v, setV] = useState<HeadValues>(() => ({
    name: head?.name ?? '', purpose: head?.purpose ?? '', method: head?.method ?? 'PER_SQFT', rate: rupees(head?.ratePaise), areaBasis: head?.areaBasis ?? 'CARPET',
    rates: Object.fromEntries(Object.entries(head?.rates ?? {}).map(([k, p]) => [k, rupees(p)])), percent: head?.percent != null ? String(head.percent) : '',
    baseHeadIds: head?.baseHeadIds ?? [], categories: head?.categories ?? [], onlyTenanted: head?.onlyTenanted ?? false, isActive: head?.isActive ?? true,
  }))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const set = <K extends keyof HeadValues>(k: K, value: HeadValues[K]) => setV((o) => ({ ...o, [k]: value }))
  const toggle = (k: 'baseHeadIds' | 'categories', id: string) => set(k, v[k].includes(id) ? v[k].filter((x) => x !== id) : [...v[k], id])
  const method = HEAD_METHODS.find((m) => m.value === v.method)
  const keys = v.method === 'BY_CATEGORY' ? UNIT_CATEGORIES.map((c) => ({ key: c.value, label: categoryLabel(c.value) })) : [...configurations, '*'].map((c) => ({ key: c, label: c === '*' ? 'Any other' : c }))
  const bases = heads.filter((h) => h.id !== head?.id && h.method !== 'PERCENT_OF_HEADS')

  const body = () => ({
    name: v.name, purpose: v.purpose, method: v.method, rate: v.rate === '' ? null : v.rate, areaBasis: v.areaBasis,
    rates: Object.fromEntries(Object.entries(v.rates).filter(([, r]) => r !== '')), percent: v.percent === '' ? null : v.percent,
    baseHeadIds: v.baseHeadIds, categories: v.categories, onlyTenanted: v.onlyTenanted, isActive: v.isActive,
  })

  // What this head comes to for a few units, as it is being filled in
  const draftHead: Head = {
    id: head?.id ?? 'new', name: v.name || 'This head', purpose: v.purpose || null, method: v.method, ratePaise: v.rate === '' ? null : Math.round(Number(v.rate) * 100), areaBasis: v.areaBasis,
    rates: Object.fromEntries(Object.entries(v.rates).filter(([, r]) => r !== '').map(([k, r]) => [k, Math.round(Number(r) * 100)])),
    percent: v.percent === '' ? null : Number(v.percent), baseHeadIds: v.baseHeadIds, categories: v.categories, onlyTenanted: v.onlyTenanted, isActive: true, sequence: 999,
  }
  const others = heads.filter((h) => h.id !== head?.id)
  const warnings = sharingWarnings(draftHead, heads)
  const examples = units.slice(0, 200).map((u) => ({ u, line: computeLines([...others, draftHead], u, 1).lines.find((l) => l.headId === draftHead.id) })).filter((x) => x.line).slice(0, 3)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true); setError('')
    try {
      if (head) await fetchJson(`/api/bill-heads/${head.id}`, jsonRequest('PUT', body()))
      else await fetchJson('/api/bill-heads', jsonRequest('POST', body()))
      toast.success(head ? 'Bill head saved' : 'Bill head added')
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={head ? `Edit ${head.name}` : 'Add bill head'} onClose={onClose} dismissible={!saving} size="lg"
      footer={<><Button onClick={onClose} disabled={saving}>Cancel</Button><Button variant="primary" type="submit" form="head-form" loading={saving}>Save</Button></>}>
      <form id="head-form" onSubmit={submit} className="form-grid">
        {error && <div className="form-span-all"><Alert variant="danger">{error}</Alert></div>}
        <TextField label="Name on the bill" required value={v.name} onChange={(e) => set('name', e.target.value)} placeholder="Service charges" />
        <SelectField label="What it is for" required value={v.purpose} onChange={(e) => set('purpose', e.target.value)} hint={headPurpose(v.purpose)?.rule || undefined}>
          <option value="">Choose…</option>
          {HEAD_PURPOSES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </SelectField>
        <SelectField label="Worked out" value={v.method} onChange={(e) => set('method', e.target.value)} hint={method?.hint}>
          {HEAD_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </SelectField>

        {v.method === 'PER_SQFT' && (
          <>
            <TextField label="₹ per sq ft a month" required type="number" step="any" min={0} inputMode="decimal" value={v.rate} onChange={(e) => set('rate', e.target.value)} />
            <SelectField label="On" value={v.areaBasis} onChange={(e) => set('areaBasis', e.target.value)}>
              {AREA_BASES.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
            </SelectField>
          </>
        )}
        {(v.method === 'FIXED' || v.method === 'PER_PARKING_SLOT') && (
          <TextField label={v.method === 'FIXED' ? '₹ a month per unit' : '₹ a month per slot'} required type="number" step="any" min={0} inputMode="decimal" value={v.rate} onChange={(e) => set('rate', e.target.value)} />
        )}
        {(v.method === 'BY_CATEGORY' || v.method === 'BY_CONFIGURATION') && (
          <div className="form-span-all">
            <div className="label-caps mb-2">₹ a month for each {v.method === 'BY_CATEGORY' ? 'unit type' : 'configuration'}</div>
            <div className="form-grid">
              {keys.map((k) => (
                <TextField key={k.key} label={k.label} type="number" step="any" min={0} inputMode="decimal" value={v.rates[k.key] ?? ''} onChange={(e) => set('rates', { ...v.rates, [k.key]: e.target.value })} />
              ))}
            </div>
          </div>
        )}
        {v.method === 'PERCENT_OF_HEADS' && (
          <>
            <TextField label="Percentage" required type="number" step="any" min={0} max={100} inputMode="decimal" value={v.percent} onChange={(e) => set('percent', e.target.value)} hint="Non-occupancy charges may not exceed 10% of service charges" />
            <div className="form-span-all">
              <div className="label-caps mb-2">Of</div>
              {bases.length === 0 ? <p className="text-sm text-muted">Add the heads it is a percentage of first</p> : (
                <div className="choice-grid">{bases.map((h) => <CheckboxField key={h.id} label={h.name} checked={v.baseHeadIds.includes(h.id)} onChange={() => toggle('baseHeadIds', h.id)} />)}</div>
              )}
            </div>
          </>
        )}

        {warnings.length > 0 && <div className="form-span-all"><Alert variant="warning">{warnings.join('. ')}. You can still save it: check with your auditor</Alert></div>}

        <div className="form-span-all">
          <div className="label-caps mb-2">Applies to (none ticked = every unit)</div>
          <div className="choice-grid">{UNIT_CATEGORIES.map((c) => <CheckboxField key={c.value} label={c.label} checked={v.categories.includes(c.value)} onChange={() => toggle('categories', c.value)} />)}</div>
        </div>
        <div className="form-span-all"><CheckboxField label="Only units given on rent" hint="For non-occupancy charges" checked={v.onlyTenanted} onChange={(e) => set('onlyTenanted', e.target.checked)} /></div>
        {head && <div className="form-span-all"><CheckboxField label="In use" hint="Switched off, it is left out of new bills" checked={v.isActive} onChange={(e) => set('isActive', e.target.checked)} /></div>}

        {v.method !== 'MANUAL' && (
          <div className="form-span-all">
            <div className="label-caps mb-2">A month comes to</div>
            {examples.length === 0 ? <p className="text-sm text-muted">Nothing yet for the first units: fill in the rate</p> : (
              <ul className="bill-lines">
                {examples.map(({ u, line }) => <li key={u.id}><span>{u.label}<span className="bill-line-basis">{line!.basis}</span></span><span>{formatPaise(line!.amountPaise)}{months > 1 ? ` (${formatPaise(line!.amountPaise * months)} a bill)` : ''}</span></li>)}
              </ul>
            )}
          </div>
        )}
      </form>
    </Modal>
  )
}
