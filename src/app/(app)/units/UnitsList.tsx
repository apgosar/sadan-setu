'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { Badge, Card, EmptyRow, FilterChips, Input, Table, Td } from '@/components/ui'
import type { UnitView } from '@/lib/building-view-types'
import { formatRupees } from '@/lib/format'
import { colorStatusLabel, occupancyLabel } from '@/lib/status'
import { UNIT_FILTERS, unitFilter } from '@/lib/unit-filters'
import { tint } from '@/components/building/building-model'

type Row = UnitView & { buildingName: string }

const fromAddress = (params: URLSearchParams) => ({ filter: unitFilter(params.get('show')).value, query: params.get('q') ?? '' })
const toAddress = (filter: string, query: string) => {
  const params = new URLSearchParams()
  if (filter !== 'ALL') params.set('show', filter)
  if (query.trim()) params.set('q', query.trim())
  return params.toString()
}

/**
 * The filter and search are kept in the address, so Back, a shared link, a dashboard card and the menu's All Units all
 * show what they ask for, and in state, so typing stays instant. The list's own changes rewrite the address without a
 * reload and are remembered until the router reports them; any other change of the address (a link to this page) replaces
 * what is shown.
 */
function useListParams() {
  const params = useSearchParams()
  const address = params.toString()
  const [state, setState] = useState(() => ({ address, pending: [] as string[], ...fromAddress(params) }))
  if (address !== state.address) {
    const ours = state.pending.indexOf(address)
    setState(ours >= 0 ? { ...state, address, pending: state.pending.slice(ours + 1) } : { address, pending: [], ...fromAddress(params) })
  }
  const update = (filter: string, query: string) => {
    const next = toAddress(filter, query)
    const last = state.pending.at(-1) ?? state.address
    setState((s) => ({ ...s, filter, query, pending: next === last ? s.pending : [...s.pending, next] }))
    if (next !== last) window.history.replaceState(null, '', next ? `/units?${next}` : '/units')
  }
  return { filter: state.filter, query: state.query, update }
}

/** Every unit of the society, searchable by number, owner, tenant, mobile, parking slot or vehicle, with the quick lists as one-click buttons. */
export default function UnitsList({ rows }: { rows: Row[] }) {
  const router = useRouter()
  const { filter, query, update } = useListParams()

  const q = query.trim().toLowerCase().replace(/\s/g, '')
  const shown = rows
    .filter(unitFilter(filter).test)
    .filter((u) => !q || [u.unitNumber, u.buildingName, ...u.ownerNames, ...u.certificateNames, u.tenantNames ?? '', u.ownerMobile ?? '', ...u.parkingSlots, ...u.vehicles]
      .some((v) => v.toLowerCase().replace(/\s/g, '').includes(q)))
  // A list with nothing in it is left out, unless it is the one showing
  const chips = UNIT_FILTERS
    .map((f) => ({ ...f, count: rows.filter(f.test).length }))
    .filter((f) => f.value === 'ALL' || f.value === filter || f.count > 0)
    .map((f) => ({ value: f.value, label: `${f.label} (${f.count})` }))

  return (
    <Card flush>
      <div className="toolbar toolbar-stack">
        <Input type="search" className="search-input" aria-label="Search units" placeholder="Unit, owner, tenant, mobile, parking or vehicle no." value={query}
          onChange={(e) => update(filter, e.target.value)} />
        <FilterChips label="Show" scroll value={filter} options={chips} onChange={(v) => update(v, query)} />
      </div>
      <Table stack="tablet">
        <thead>
          <tr><th>Unit</th><th>Owner (as on certificate)</th><th>Occupancy</th><th>Parking</th><th>Dues</th><th>Records</th></tr>
        </thead>
        <tbody>
          {shown.length === 0 && <EmptyRow colSpan={6}>No units match</EmptyRow>}
          {shown.map((u) => (
            <tr key={u.id} className="row-link" onClick={() => router.push(`/units/${u.id}`)}>
              <Td label="Unit" lead><Link href={`/units/${u.id}`} className="font-semibold nowrap" onClick={(e) => e.stopPropagation()}>{u.unitNumber}</Link>{!u.isActive && <> <Badge variant="muted">Not in use</Badge></>}<div className="text-xs text-muted">{u.buildingName}{u.configuration ? ` · ${u.configuration}` : ''}</div></Td>
              <Td label="Owner">{(u.certificateNames.length ? u.certificateNames : u.ownerNames).join(', ') || <span className="text-muted">—</span>}</Td>
              <Td label="Occupancy">{u.tenantNames ? `Tenant: ${u.tenantNames}` : occupancyLabel(u.occupancyType)}</Td>
              <Td label="Parking">{u.parkingSlots.join(', ') || <span className="text-muted">—</span>}</Td>
              <Td label="Dues">{u.duesPaise > 0 ? formatRupees(u.duesPaise / 100) : <span className="text-muted">Nil</span>}</Td>
              <Td label="Records"><span className="bv-status-pill bv-status-pill-sm" style={tint(u.status.records)} title={u.warnings.map((w) => w.message).join('\n')}>{colorStatusLabel(u.status.records)}</span></Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Card>
  )
}
