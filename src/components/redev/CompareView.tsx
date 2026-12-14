'use client'

import Link from 'next/link'
import { ArrowLeft, FileDown, Send } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'
import { Alert, Button, ButtonLink, Card, CardHeader, CheckboxField, FilterChips, Modal, PageHeader, SelectField, StatusBadge, Table, WhatsAppLogo, cn, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { formatNumber, formatPaise } from '@/lib/format'
import { formatPhone } from '@/lib/phone'
import { compareOffers, comparisonTable, isCommercial, problems, UNIT_GROUPS, unitRows, type CompareUnit, type UnitGroup } from '@/lib/redev/compare'
import type { ProposalView } from '@/lib/redev/proposals'
import { UnitBreakdown } from './ProposalForm'

interface Member { id: string; name: string; mobile: string | null; role: string }

/** Two to five offers side by side: the society's view, one unit's view and every unit's. */
export default function CompareView({ offers, units, marketRatePaise, canSend, committee, whatsappLive }: {
  offers: ProposalView[]; units: CompareUnit[]; marketRatePaise: number | null; canSend: boolean; committee: Member[]; whatsappLive: boolean
}) {
  const [group, setGroup] = useState<UnitGroup>('ALL')
  const [unitId, setUnitId] = useState(units.find((u) => !isCommercial(u.category))?.id ?? units[0]?.id ?? '')
  const [everyUnit, setEveryUnit] = useState(false)
  const [sending, setSending] = useState(false)
  const comparison = useMemo(() => compareOffers(offers, units, marketRatePaise), [offers, units, marketRatePaise])
  const table = useMemo(() => comparisonTable(comparison, units, group, marketRatePaise), [comparison, units, group, marketRatePaise])
  const rows = useMemo(() => (everyUnit ? unitRows(comparison, units, group, marketRatePaise) : []), [everyUnit, comparison, units, group, marketRatePaise])
  const left = useMemo(() => problems(comparison, units), [comparison, units])
  const hasShops = units.some((u) => isCommercial(u.category))
  const ids = offers.map((o) => o.id).join(',')
  const pdfHref = `/api/redev-comparison/pdf?ids=${ids}&group=${group}`

  const mine = comparison.map((c) => c.byUnit.get(unitId)).filter((o) => !!o)
  const mineBest = (() => {
    const vals = mine.map((o) => (o.existingSqft > 0 ? (marketRatePaise ? o.totalPaise : o.cashPaise) : -Infinity))
    const max = Math.max(...vals)
    return vals.filter((v) => v === max).length === vals.length ? -1 : vals.indexOf(max)
  })()

  return (
    <>
      <PageHeader
        subtitle={`${offers.length} proposals, ${table.unitCount} units`}
        actions={
          <>
            <ButtonLink href="/redevelopment"><ArrowLeft /> Proposals</ButtonLink>
            <ButtonLink href={pdfHref} target="_blank" rel="noreferrer"><FileDown /> PDF</ButtonLink>
            {canSend && <Button variant="primary" onClick={() => setSending(true)}><WhatsAppLogo /> Send to committee</Button>}
          </>
        }
      />
      {!marketRatePaise && <Alert variant="info" className="mb-4">The extra area is compared in sq ft only. <Link href="/redevelopment">Set the market rate a sq ft</Link> to add its value to each unit&apos;s benefit.</Alert>}
      {hasShops && (
        <div className="toolbar">
          <FilterChips<UnitGroup> label="Units" value={group} onChange={setGroup} options={UNIT_GROUPS.map((g) => ({ value: g.value, label: g.label }))} />
        </div>
      )}

      <Card flush className="mb-4">
        <Table flush className="compare-table">
          <thead>
            <tr>
              <th scope="col"><span className="sr-only">Term</span></th>
              {offers.map((o) => (
                <th key={o.id} scope="col" className="compare-offer"><Link href={`/redevelopment/${o.id}`}>{o.developerName}</Link><div><StatusBadge kind="proposal" status={o.status} /></div></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map(({ row, shown, best }, n) => {
              const head = n === 0 || table.rows[n - 1].row.section !== row.section
              return (
                <Fragment key={`${row.section}-${row.label}`}>
                  {head && <tr className="compare-section"><th scope="rowgroup" colSpan={offers.length + 1}>{row.section}</th></tr>}
                  <tr className={cn(row.strong && 'compare-strong')}>
                    <th scope="row">{row.label}</th>
                    {shown.map((v, i) => <td key={i} className={cn(row.format === 'text' ? 'compare-text' : 'amount', best.has(i) && 'is-best')}>{v}</td>)}
                  </tr>
                </Fragment>
              )
            })}
          </tbody>
        </Table>
      </Card>
      <p className="text-xs text-muted mb-4">The best figure in each row is marked. Averages are per unit. Worked out from the terms entered; check them against each developer&apos;s offer letter.</p>
      {left.length > 0 && <Alert variant="warning" className="mb-4" title={`${left.length} unit${left.length === 1 ? '' : 's'} not worked out`}>{left.slice(0, 6).join('; ')}{left.length > 6 ? ` and ${left.length - 6} more` : ''}</Alert>}

      <Card className="p-5 mb-4">
        <CardHeader title="What a unit gets" />
        <SelectField label="Unit" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
          {units.map((u) => <option key={u.id} value={u.id}>{u.label}{u.configuration ? ` · ${u.configuration}` : ''}</option>)}
        </SelectField>
        <div className="proposal-grid">
          {mine.map((o, i) => (
            <div key={offers[i].id} className={cn('unit-offer', i === mineBest && 'is-best')}>
              <div className="font-semibold mb-2">{offers[i].developerName}{i === mineBest && <span className="badge badge-success ml-2">Best for this unit</span>}</div>
              <UnitBreakdown outcome={o} marketRatePaise={marketRatePaise} />
            </div>
          ))}
        </div>
      </Card>

      <Card flush>
        <div className="card-intro">
          <CardHeader title="Every unit" actions={<Button size="sm" onClick={() => setEveryUnit((v) => !v)}>{everyUnit ? 'Hide' : 'Show'}</Button>} />
          {!everyUnit && <p className="text-sm text-muted mb-4">Each unit&apos;s new area and {marketRatePaise ? 'total benefit' : 'cash'} under every proposal.</p>}
        </div>
        {everyUnit && (
          <Table flush className="compare-table">
            <thead>
              <tr>
                <th scope="col">Unit</th>
                <th scope="col" className="text-right">Today</th>
                {offers.map((o) => <th key={o.id} scope="col" className="text-right">{o.developerName}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.unit.id}>
                  <th scope="row">{r.unit.label}<div className="text-xs text-muted">{r.unit.configuration}</div></th>
                  <td className="amount">{r.existingSqft ? `${formatNumber(r.existingSqft)} sq ft` : '—'}</td>
                  {r.cells.map((o, i) => (
                    <td key={i} className={cn('amount', r.best.has(i) && 'is-best')}>
                      {o.existingSqft > 0 ? <>{formatPaise(marketRatePaise ? o.totalPaise : o.cashPaise)}<div className="text-xs text-muted">{formatNumber(o.newSqft)} sq ft</div></> : '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {sending && <SendModal ids={offers.map((o) => o.id)} group={group} committee={committee} whatsappLive={whatsappLive} onClose={() => setSending(false)} />}
    </>
  )
}

const RESULT_TEXT: Record<string, string> = { SENT: 'sent', SIMULATED: 'sent (test mode)', NO_MOBILE: 'no mobile number', FAILED: 'not sent' }

function SendModal({ ids, group, committee, whatsappLive, onClose }: { ids: string[]; group: UnitGroup; committee: Member[]; whatsappLive: boolean; onClose: () => void }) {
  const toast = useToast()
  const [chosen, setChosen] = useState(() => committee.filter((m) => m.mobile).map((m) => m.id))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [results, setResults] = useState<{ name: string; status: string }[] | null>(null)
  const toggle = (id: string) => setChosen((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]))

  async function send() {
    setBusy(true); setError('')
    try {
      const res = await fetchJson<{ data: { results: { name: string; status: string }[] } }>('/api/redev-comparison/send', jsonRequest('POST', { ids, group, membershipIds: chosen }))
      setResults(res.data.results)
      const ok = res.data.results.filter((r) => r.status === 'SENT' || r.status === 'SIMULATED').length
      toast.success(`Comparison sent to ${ok} of ${res.data.results.length}`)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Send the comparison" subtitle="The PDF goes to each person on WhatsApp" onClose={onClose} dismissible={!busy}
      footer={results ? <Button variant="primary" onClick={onClose}>Done</Button> : <><Button onClick={onClose} disabled={busy}>Cancel</Button><Button variant="primary" onClick={send} loading={busy} disabled={chosen.length === 0}><Send /> Send to {chosen.length}</Button></>}>
      {error && <Alert variant="danger" className="mb-3">{error}</Alert>}
      {!whatsappLive && !results && <Alert variant="info" className="mb-3" noScroll>WhatsApp is in test mode: nothing leaves until the Gupshup settings are added.</Alert>}
      {results ? (
        <ul className="kv-list">
          {results.map((r, i) => <li key={i} className="kv-row"><span className="kv-label">{r.name}</span><span className="kv-value">{RESULT_TEXT[r.status] ?? r.status}</span></li>)}
        </ul>
      ) : (
        <div className="grid gap-2">
          {committee.map((m) => (
            <CheckboxField key={m.id} checked={chosen.includes(m.id)} disabled={!m.mobile} onChange={() => toggle(m.id)}
              label={`${m.name} · ${m.role}`} hint={m.mobile ? formatPhone(m.mobile) : 'No mobile number'} />
          ))}
        </div>
      )}
    </Modal>
  )
}
