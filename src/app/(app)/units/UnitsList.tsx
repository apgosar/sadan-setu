'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Card, EmptyRow, Input, Select, Table, Td } from '@/components/ui'
import type { UnitView } from '@/lib/building-view-types'
import { formatRupees } from '@/lib/format'
import { colorStatusLabel, occupancyLabel } from '@/lib/status'
import { UNIT_FILTERS, unitFilter } from '@/lib/unit-filters'
import { tint } from '@/components/building/building-model'

type Row = UnitView & { buildingName: string }

/** Every unit of the society, searchable by number, owner, tenant, mobile, parking slot or vehicle, with the quick lists. */
export default function UnitsList({ rows, initialFilter, initialQuery }: { rows: Row[]; initialFilter: string; initialQuery: string }) {
  const router = useRouter()
  const [filter, setFilter] = useState(unitFilter(initialFilter).value)
  const [query, setQuery] = useState(initialQuery)

  const q = query.trim().toLowerCase()
  const test = unitFilter(filter).test
  const shown = rows
    .filter(test)
    .filter((u) => !q || [u.unitNumber, u.buildingName, ...u.ownerNames, ...u.certificateNames, u.tenantNames ?? '', u.ownerMobile ?? '', ...u.parkingSlots, ...u.vehicles]
      .some((v) => v.toLowerCase().replace(/\s/g, '').includes(q.replace(/\s/g, ''))))

  return (
    <Card flush>
      <div className="toolbar">
        <Input type="search" className="search-input" aria-label="Search units" placeholder="Unit, owner, tenant, mobile, parking or vehicle no." value={query} onChange={(e) => setQuery(e.target.value)} />
        <Select aria-label="Show" value={filter} onChange={(e) => { setFilter(e.target.value); router.replace(`/units?show=${e.target.value}`, { scroll: false }) }}>
          {UNIT_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label} ({rows.filter(f.test).length})</option>)}
        </Select>
      </div>
      <Table stack>
        <thead>
          <tr><th>Unit</th><th>Owner (as on certificate)</th><th>Occupancy</th><th>Parking</th><th>Dues</th><th>Records</th></tr>
        </thead>
        <tbody>
          {shown.length === 0 && <EmptyRow colSpan={6}>No units match</EmptyRow>}
          {shown.map((u) => (
            <tr key={u.id} className="row-link" onClick={() => router.push(`/units/${u.id}`)}>
              <Td label="Unit" lead><Link href={`/units/${u.id}`} className="font-semibold" onClick={(e) => e.stopPropagation()}>{u.unitNumber}</Link><div className="text-xs text-muted">{u.buildingName}{u.configuration ? ` · ${u.configuration}` : ''}</div></Td>
              <Td label="Owner">{(u.certificateNames.length ? u.certificateNames : u.ownerNames).join(', ') || <span className="text-muted">—</span>}</Td>
              <Td label="Occupancy">{u.tenantNames ? `Tenant: ${u.tenantNames}` : occupancyLabel(u.occupancyType)}</Td>
              <Td label="Parking">{u.parkingSlots.join(', ') || <span className="text-muted">—</span>}</Td>
              <Td label="Dues">{u.duesPaise > 0 ? formatRupees(u.duesPaise / 100) : <span className="text-muted">Nil</span>}</Td>
              <Td label="Records"><span className="bv-status-pill" style={tint(u.status.records)} title={u.warnings.map((w) => w.message).join('\n')}>{colorStatusLabel(u.status.records)}</span></Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Card>
  )
}
