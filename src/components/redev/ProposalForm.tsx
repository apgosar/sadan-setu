'use client'

import { Trash2 } from 'lucide-react'
import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Button, ButtonLink, Card, CardHeader, PhoneField, SelectField, TextareaField, TextField, useConfirm, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { phoneFieldValue } from '@/lib/phone'
import { CORPUS_ON, EXTRA_AREA_MODES, formatValue, isCommercial, unitOutcome, type CompareUnit, type OfferTerms } from '@/lib/redev/compare'
import type { ProposalView } from '@/lib/redev/proposals'
import { PROPOSAL_STATUS } from '@/lib/status'
import { AREA_BASES } from '@/lib/unit-area'
import { isoDay } from '@/lib/billing/periods'

const rupees = (paise: number | null | undefined) => (paise == null ? '' : String(paise / 100))
const num = (n: number | null | undefined) => (n == null ? '' : String(n))
const toNum = (s: string) => (s.trim() === '' ? null : Number(s))
const toPaise = (s: string) => (s.trim() === '' ? null : Math.round(Number(s) * 100))

function initial(p: ProposalView | null) {
  return {
    developerName: p?.developerName ?? '', contactName: p?.contactName ?? '', contactMobile: phoneFieldValue(p?.contactMobile),
    receivedOn: p ? p.receivedOn.slice(0, 10) : isoDay(new Date()), validUntil: p?.validUntil?.slice(0, 10) ?? '', status: p?.status ?? 'RECEIVED',
    areaBasis: p?.areaBasis ?? 'CARPET', extraAreaMode: p?.extraAreaMode ?? 'PERCENT', extraAreaPercent: num(p?.extraAreaPercent), extraAreaSqft: num(p?.extraAreaSqft),
    newAreaByConfiguration: Object.fromEntries(Object.entries(p?.newAreaByConfiguration ?? {}).map(([k, v]) => [k, String(v)])) as Record<string, string>,
    rentPerSqft: rupees(p?.rentPerSqftPaise), rentMonths: num(p?.rentMonths), rentEscalationPercent: num(p?.rentEscalationPercent),
    corpusPerSqft: rupees(p?.corpusPerSqftPaise), corpusOn: p?.corpusOn ?? 'EXISTING', shifting: rupees(p?.shiftingPaise), brokerageMonths: num(p?.brokerageMonths),
    hardship: rupees(p?.hardshipPaise), commercialExtraAreaPercent: num(p?.commercialExtraAreaPercent), commercialRentPerSqft: rupees(p?.commercialRentPerSqftPaise),
    commercialCorpusPerSqft: rupees(p?.commercialCorpusPerSqftPaise), parkingPerUnit: num(p?.parkingPerUnit), constructionMonths: num(p?.constructionMonths),
    delayPenalty: rupees(p?.delayPenaltyPaise), bankGuarantee: rupees(p?.bankGuaranteePaise), amenities: p?.amenities ?? '', notes: p?.notes ?? '',
  }
}
type Values = ReturnType<typeof initial>

/** The form as offer terms, for the live preview (the server checks and stores the real thing). */
function asTerms(v: Values): OfferTerms {
  return {
    id: 'preview', developerName: v.developerName, areaBasis: v.areaBasis, extraAreaMode: v.extraAreaMode,
    extraAreaPercent: toNum(v.extraAreaPercent), extraAreaSqft: toNum(v.extraAreaSqft),
    newAreaByConfiguration: Object.fromEntries(Object.entries(v.newAreaByConfiguration).filter(([, a]) => a.trim() !== '').map(([k, a]) => [k, Number(a)])),
    rentPerSqftPaise: toPaise(v.rentPerSqft) ?? 0, rentMonths: toNum(v.rentMonths) ?? 0, rentEscalationPercent: toNum(v.rentEscalationPercent) ?? 0,
    corpusPerSqftPaise: toPaise(v.corpusPerSqft) ?? 0, corpusOn: v.corpusOn, shiftingPaise: toPaise(v.shifting) ?? 0, brokerageMonths: toNum(v.brokerageMonths) ?? 0,
    hardshipPaise: toPaise(v.hardship) ?? 0, commercialExtraAreaPercent: toNum(v.commercialExtraAreaPercent), commercialRentPerSqftPaise: toPaise(v.commercialRentPerSqft),
    commercialCorpusPerSqftPaise: toPaise(v.commercialCorpusPerSqft), parkingPerUnit: toNum(v.parkingPerUnit), constructionMonths: toNum(v.constructionMonths),
    delayPenaltyPaise: toPaise(v.delayPenalty), bankGuaranteePaise: toPaise(v.bankGuarantee), validUntil: v.validUntil || null, amenities: v.amenities || null,
  }
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <Card className="p-5 mb-4">
      <CardHeader title={title} />
      {hint && <p className="text-sm text-muted mb-3">{hint}</p>}
      <div className="form-grid">{children}</div>
    </Card>
  )
}

/** Add or change a developer's proposal. Read-only for those who may not change proposals. */
export default function ProposalForm({ proposal, units, marketRatePaise, canEdit }: { proposal: ProposalView | null; units: CompareUnit[]; marketRatePaise: number | null; canEdit: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()
  const [v, setV] = useState(() => initial(proposal))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [sampleId, setSampleId] = useState(units.find((u) => !isCommercial(u.category))?.id ?? units[0]?.id ?? '')
  const set = <K extends keyof Values>(k: K, value: Values[K]) => setV((o) => ({ ...o, [k]: value }))
  const field = (k: keyof Values) => ({ value: v[k] as string, onChange: (e: { target: { value: string } }) => set(k, e.target.value as never) })
  const configurations = useMemo(() => [...new Set(units.filter((u) => !isCommercial(u.category)).map((u) => u.configuration).filter(Boolean))].sort(), [units])
  const hasShops = units.some((u) => isCommercial(u.category))
  const sample = units.find((u) => u.id === sampleId)
  const outcome = sample ? unitOutcome(asTerms(v), sample, marketRatePaise) : null

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true); setError('')
    const body = { ...v, contactMobile: v.contactMobile, newAreaByConfiguration: v.extraAreaMode === 'BY_CONFIGURATION' ? Object.fromEntries(Object.entries(v.newAreaByConfiguration).filter(([, a]) => a.trim() !== '')) : null }
    try {
      if (proposal) {
        await fetchJson(`/api/redev-proposals/${proposal.id}`, jsonRequest('PUT', body))
        toast.success('Proposal saved')
        router.refresh()
      } else {
        const res = await fetchJson<{ data: { id: string } }>('/api/redev-proposals', jsonRequest('POST', body))
        toast.success('Proposal added')
        router.push(`/redevelopment/${res.data.id}`)
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!proposal || !(await confirm({ title: `Delete the proposal from ${proposal.developerName}?`, message: 'It is removed from every comparison. This cannot be undone.', confirmLabel: 'Delete', danger: true }))) return
    try {
      await fetchJson(`/api/redev-proposals/${proposal.id}`, { method: 'DELETE' })
      toast.success('Proposal deleted')
      router.push('/redevelopment')
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <form onSubmit={submit}>
      <fieldset disabled={!canEdit} className="plain-fieldset">
        {error && <Alert variant="danger" className="mb-4">{error}</Alert>}
        <Section title="Developer">
          <TextField label="Developer" required {...field('developerName')} placeholder="Name of the company" />
          <SelectField label="Status" {...field('status')}>
            {Object.entries(PROPOSAL_STATUS).map(([value, s]) => <option key={value} value={value}>{s.label}</option>)}
          </SelectField>
          <TextField label="Contact person" {...field('contactName')} />
          <PhoneField label="Contact mobile" value={v.contactMobile} onValueChange={(m) => set('contactMobile', m)} />
          <TextField label="Received on" type="date" required {...field('receivedOn')} />
          <TextField label="Valid until" type="date" {...field('validUntil')} />
        </Section>

        <Section title="New homes" hint="What each member gets in place of today's home">
          <SelectField label="Offer is on" {...field('areaBasis')} hint="The existing area the extra, rent and corpus are worked out on">
            {AREA_BASES.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
          </SelectField>
          <SelectField label="Extra area" {...field('extraAreaMode')}>
            {EXTRA_AREA_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </SelectField>
          {v.extraAreaMode === 'PERCENT' && <TextField label="Extra area (%)" required type="number" step="any" min={0} inputMode="decimal" {...field('extraAreaPercent')} hint="30 = a 500 sq ft home becomes 650 sq ft" />}
          {v.extraAreaMode === 'FIXED' && <TextField label="Extra sq ft for every unit" required type="number" step="any" min={0} inputMode="decimal" {...field('extraAreaSqft')} />}
          {v.extraAreaMode === 'BY_CONFIGURATION' && (
            <div className="form-span-all">
              <div className="label-caps mb-2">New area (sq ft) for each configuration</div>
              <div className="form-grid">
                {[...configurations, '*'].map((c) => (
                  <TextField key={c} label={c === '*' ? 'Any other' : c} type="number" step="any" min={0} inputMode="decimal" value={v.newAreaByConfiguration[c] ?? ''}
                    onChange={(e) => set('newAreaByConfiguration', { ...v.newAreaByConfiguration, [c]: e.target.value })} />
                ))}
              </div>
            </div>
          )}
          <TextField label="Car parking slots per flat" type="number" step="any" min={0} inputMode="decimal" {...field('parkingPerUnit')} />
          {hasShops && <TextField label="Shops and offices: extra area (%)" type="number" step="any" min={0} inputMode="decimal" {...field('commercialExtraAreaPercent')} hint="Blank = the same as flats" />}
        </Section>

        <Section title="Rent while rebuilding" hint="Rent is on the existing area">
          <TextField label="Rent a sq ft a month (₹)" type="number" step="any" min={0} inputMode="decimal" {...field('rentPerSqft')} />
          <TextField label="Rent for (months)" type="number" min={0} inputMode="numeric" {...field('rentMonths')} hint="Construction time plus any buffer" />
          <TextField label="Rent goes up each year (%)" type="number" step="any" min={0} inputMode="decimal" {...field('rentEscalationPercent')} />
          <TextField label="Brokerage (months of rent)" type="number" step="any" min={0} inputMode="decimal" {...field('brokerageMonths')} />
          {hasShops && <TextField label="Shops and offices: rent a sq ft (₹)" type="number" step="any" min={0} inputMode="decimal" {...field('commercialRentPerSqft')} hint="Blank = the same as flats" />}
        </Section>

        <Section title="Corpus and other money">
          <TextField label="Corpus a sq ft (₹)" type="number" step="any" min={0} inputMode="decimal" {...field('corpusPerSqft')} />
          <SelectField label="Corpus is on" {...field('corpusOn')}>
            {CORPUS_ON.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </SelectField>
          <TextField label="Shifting charges each way (₹)" type="number" step="any" min={0} inputMode="decimal" {...field('shifting')} hint="Counted twice: moving out and moving back" />
          <TextField label="Hardship allowance or other one-time payment (₹)" type="number" step="any" min={0} inputMode="decimal" {...field('hardship')} />
          {hasShops && <TextField label="Shops and offices: corpus a sq ft (₹)" type="number" step="any" min={0} inputMode="decimal" {...field('commercialCorpusPerSqft')} hint="Blank = the same as flats" />}
        </Section>

        <Section title="Timeline and security">
          <TextField label="New homes in (months)" type="number" min={0} inputMode="numeric" {...field('constructionMonths')} />
          <TextField label="Penalty a month per unit if late (₹)" type="number" step="any" min={0} inputMode="decimal" {...field('delayPenalty')} />
          <TextField label="Bank guarantee (₹)" type="number" step="any" min={0} inputMode="decimal" {...field('bankGuarantee')} />
          <TextareaField label="Amenities" rows={3} {...field('amenities')} wrapperClassName="form-span-all" placeholder="Lifts, gym, clubhouse, solar, EV charging …" />
          <TextareaField label="Notes" rows={3} {...field('notes')} wrapperClassName="form-span-all" placeholder="Anything else in the offer, questions to ask the developer …" />
        </Section>
      </fieldset>

      {units.length > 0 && (
        <Card className="p-5 mb-4">
          <CardHeader title="What a unit gets" />
          <SelectField label="Unit" value={sampleId} onChange={(e) => setSampleId(e.target.value)}>
            {units.map((u) => <option key={u.id} value={u.id}>{u.label}{u.configuration ? ` · ${u.configuration}` : ''}</option>)}
          </SelectField>
          {outcome && <UnitBreakdown outcome={outcome} marketRatePaise={marketRatePaise} />}
        </Card>
      )}

      {canEdit && (
        <div className="flex gap-2 wrap">
          <Button type="submit" variant="primary" loading={saving}>{proposal ? 'Save proposal' : 'Add proposal'}</Button>
          <ButtonLink href="/redevelopment">Cancel</ButtonLink>
          {proposal && <Button variant="ghost" onClick={remove}><Trash2 /> Delete</Button>}
        </div>
      )}
    </form>
  )
}

/** One unit's outcome under one offer, line by line. */
export function UnitBreakdown({ outcome: o, marketRatePaise }: { outcome: ReturnType<typeof unitOutcome>; marketRatePaise: number | null }) {
  if (o.problem && o.existingSqft === 0) return <Alert variant="warning" noScroll>{o.problem}</Alert>
  const rs = (paise: number) => formatValue(paise, 'money')
  const sq = (n: number) => `${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })} sq ft`
  return (
    <>
      {o.problem && <Alert variant="warning" noScroll className="mb-2">{o.problem}</Alert>}
      <ul className="bill-lines">
        <li><span>Area today</span><span>{sq(o.existingSqft)}</span></li>
        <li><span>New home<span className="bill-line-basis">{o.extraSqft >= 0 ? `${sq(o.extraSqft)} more` : `${sq(-o.extraSqft)} less`}</span></span><span className="font-semibold">{sq(o.newSqft)}</span></li>
        <li><span>Rent while rebuilding<span className="bill-line-basis">{rs(o.monthlyRentPaise)} a month to start</span></span><span>{rs(o.rentPaise)}</span></li>
        <li><span>Corpus</span><span>{rs(o.corpusPaise)}</span></li>
        <li><span>Shifting (both ways)</span><span>{rs(o.shiftingPaise)}</span></li>
        <li><span>Brokerage</span><span>{rs(o.brokeragePaise)}</span></li>
        {o.hardshipPaise > 0 && <li><span>Hardship allowance</span><span>{rs(o.hardshipPaise)}</span></li>}
        <li className="bill-lines-total"><span>Cash in all</span><span>{rs(o.cashPaise)}</span></li>
        {marketRatePaise ? (
          <>
            <li><span>Value of the extra area<span className="bill-line-basis">at {rs(marketRatePaise)} a sq ft</span></span><span>{rs(o.extraValuePaise)}</span></li>
            <li className="bill-lines-total"><span>Total benefit</span><span>{rs(o.totalPaise)}</span></li>
          </>
        ) : null}
      </ul>
    </>
  )
}
