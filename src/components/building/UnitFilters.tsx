'use client'

import type { CSSProperties } from 'react'
import { Button, cn } from '@/components/ui'
import { COLOR_MODES, colorStatusLabel, colorStatusesOf, type ColorMode } from '@/lib/status'
import { getStatusColor, type WingData } from './building-model'

export interface FilterState { status: string; type: string }

interface Props {
  wings: WingData[]
  selectedWingIdx: number
  onSelectWing: (idx: number) => void
  mode: ColorMode
  onMode: (mode: ColorMode) => void
  types: string[]
  filters: FilterState
  onStatus: (status: string) => void
  onType: (type: string) => void
  typeCount: (type: string) => number
  statusCount: (status: string) => number
}

const Count = ({ n }: { n: number }) => <span className="bv-chip-count">{n}</span>

const statusStyle = (status: string): CSSProperties => ({
  '--chip-bg': getStatusColor(status).top,
  '--chip-border': getStatusColor(status).stroke,
} as CSSProperties)

/** Building tabs, the "Colour by" switch, and the unit-type and status filters. Counts say how many units each choice would show. */
export default function UnitFilters({ wings, selectedWingIdx, onSelectWing, mode, onMode, types, filters, onStatus, onType, typeCount, statusCount }: Props) {
  const typeChip = (type: string, label: string) => (
    <button key={type} type="button" className={cn('bv-chip', filters.type === type && 'is-active')} aria-pressed={filters.type === type} onClick={() => onType(type)}>
      {label}<Count n={typeCount(type)} />
    </button>
  )

  return (
    <div className="bv-toolbar">
      {wings.length > 1 && (
        <div className="bv-wings" role="group" aria-label="Building">
          {wings.map((wing, idx) => (
            <Button key={wing.id} variant={idx === selectedWingIdx ? 'primary' : 'secondary'} aria-pressed={idx === selectedWingIdx} onClick={() => onSelectWing(idx)}>
              {wing.name}
            </Button>
          ))}
        </div>
      )}

      <div className="bv-filters">
        <div className="bv-chips" role="group" aria-label="Colour by">
          <span className="bv-chips-label">Colour by</span>
          {COLOR_MODES.map((m) => (
            <button key={m.value} type="button" className={cn('bv-chip', mode === m.value && 'is-active')} aria-pressed={mode === m.value} onClick={() => onMode(m.value)}>
              {m.label}
            </button>
          ))}
        </div>

        {types.length > 1 && (
          <div className="bv-chips" role="group" aria-label="Unit type">
            {typeChip('ALL', 'All types')}
            {types.map((t) => typeChip(t, t))}
          </div>
        )}

        <div className="bv-chips" role="group" aria-label="Status">
          <button type="button" className={cn('bv-chip', filters.status === 'ALL' && 'is-active')} aria-pressed={filters.status === 'ALL'} onClick={() => onStatus('ALL')}>
            All units<Count n={statusCount('ALL')} />
          </button>
          {colorStatusesOf(mode).map((status) => (
            <button
              key={status}
              type="button"
              className={cn('bv-chip', filters.status === status && 'is-active', filters.status !== 'ALL' && filters.status !== status && 'is-dim')}
              aria-pressed={filters.status === status}
              style={statusStyle(status)}
              onClick={() => onStatus(status)}
            >
              {colorStatusLabel(status)}<Count n={statusCount(status)} />
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
