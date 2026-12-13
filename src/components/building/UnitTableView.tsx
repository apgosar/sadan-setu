'use client'

import { Input, Td, cn } from '@/components/ui'
import { colorStatusLabel, occupancyLabel } from '@/lib/status'
import { floorLabel } from '@/lib/structure'
import { tint, type UnitData } from './building-model'

export interface UnitRow { unit: UnitData; buildingName: string }

interface Props {
  rows: UnitRow[]
  query: string
  onQuery: (q: string) => void
  selectedId: string | null
  onSelect: (unit: UnitData) => void
  outerRef: (el: HTMLDivElement | null) => void
}

/** Every unit of the building as a searchable table; it feeds the same unit panel as the 3D view. */
export default function UnitTableView({ rows, query, onQuery, selectedId, onSelect, outerRef }: Props) {
  return (
    <div ref={outerRef} className="bv-table">
      <div className="bv-table-bar">
        <Input type="search" className="search-input" aria-label="Search units" placeholder="Search unit, owner, tenant, parking or vehicle no." value={query} onChange={(e) => onQuery(e.target.value)} />
        <span className="text-sm text-muted">{rows.length} units · tap a row for details</span>
      </div>
      <div className="bv-table-scroll" data-scroll>
        {rows.length === 0 ? (
          <div className="empty-state">No units match the current filters</div>
        ) : (
          <table className="table-stack">
            <thead>
              <tr><th>Unit</th><th>Floor</th><th>Owner</th><th>Occupancy</th><th>Parking</th><th>Status</th></tr>
            </thead>
            <tbody>
              {rows.map(({ unit }) => (
                <tr
                  key={unit.id}
                  tabIndex={0}
                  className={cn('row-link', selectedId === unit.id && 'is-selected')}
                  onClick={() => onSelect(unit)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(unit) } }}
                >
                  <Td label="Unit" className="font-semibold">{unit.unitNumber}</Td>
                  <Td label="Floor">{floorLabel(unit.floorNumber)}</Td>
                  <Td label="Owner">{unit.ownerNames.join(', ') || <span className="text-muted">—</span>}</Td>
                  <Td label="Occupancy">{unit.tenantNames ? `Tenant: ${unit.tenantNames}` : occupancyLabel(unit.occupancyType)}</Td>
                  <Td label="Parking">{unit.parkingSlots.join(', ') || <span className="text-muted">—</span>}</Td>
                  <Td label="Status"><span className="bv-status-pill" style={tint(unit.status)}>{colorStatusLabel(unit.status)}</span></Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
