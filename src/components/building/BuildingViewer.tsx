'use client'

import { Building2, List } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, ButtonLink, EmptyState } from '@/components/ui'
import type { BuildingView } from '@/lib/building-view-types'
import type { ColorMode } from '@/lib/status'
import BuildingCanvas from './BuildingCanvas'
import UnitFilters from './UnitFilters'
import UnitTableView, { type UnitRow } from './UnitTableView'
import UnitDetailPanel from './UnitDetailPanel'
import { statusMatches, toWing, type UnitData } from './building-model'

const TABLET_MAX = '(max-width: 1100px)' // keep in step with the breakpoint in building.css
const MODE_KEY = 'society.building-colour-mode'

/**
 * The society's buildings as a 3D stack or a table, coloured by occupancy, dues or records, with filters and a side
 * panel for the selected unit that leads to its full record. All data comes from the server page in one go.
 */
export default function BuildingViewer({ buildings, canSetup }: { buildings: BuildingView[]; canSetup: boolean }) {
  const [view, setView] = useState<'3d' | 'table'>('3d')
  const [mode, setModeState] = useState<ColorMode>('occupancy')
  const [selectedIdx, setSelectedIdx] = useState(0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [filterStatus, setFilterStatus] = useState('ALL')
  const [typeFilter, setTypeFilter] = useState('ALL')
  const [query, setQuery] = useState('')

  // The colour choice is remembered on this device (read after hydration so server and client markup match)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(MODE_KEY)
      if (saved === 'occupancy' || saved === 'dues' || saved === 'records') setModeState(saved) // eslint-disable-line react-hooks/set-state-in-effect -- reading a saved preference once
    } catch { /* not remembered */ }
  }, [])
  const setMode = (m: ColorMode) => {
    setModeState(m)
    setFilterStatus('ALL')
    try { localStorage.setItem(MODE_KEY, m) } catch { /* not remembered */ }
  }

  const wings = useMemo(() => buildings.map((b) => toWing(b, mode)), [buildings, mode])

  // The panel matches the building's height on desktop so a long list cannot stretch the page
  const [stageEl, stageRef] = useState<HTMLDivElement | null>(null)
  const [stageHeight, setStageHeight] = useState<number | null>(null)
  useEffect(() => {
    if (!stageEl) return
    const ro = new ResizeObserver(() => setStageHeight(stageEl.offsetHeight))
    ro.observe(stageEl)
    return () => ro.disconnect()
  }, [stageEl])

  // On a phone or tablet the panel sits below the building: bring it into view when a unit is picked
  const panelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (selectedId && window.matchMedia?.(TABLET_MAX).matches) panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [selectedId])

  if (buildings.length === 0) {
    return (
      <EmptyState title={<><Building2 /> No buildings yet</>}>
        <p className="mb-3">Add the society&apos;s buildings and units to see them here.</p>
        {canSetup && <ButtonLink href="/setup" variant="primary">Set up buildings</ButtonLink>}
      </EmptyState>
    )
  }

  const wing = wings[Math.min(selectedIdx, wings.length - 1)]
  const units = wing.floors.flatMap((f) => f.units)
  const selected = units.find((u) => u.id === selectedId) ?? null
  const typesInWing = Array.from(new Set(units.map((u) => u.configuration || u.category))).filter(Boolean).sort()
  const filterType = typeFilter !== 'ALL' && !typesInWing.includes(typeFilter) ? 'ALL' : typeFilter
  const typeOf = (u: UnitData) => u.configuration || u.category
  const typeOk = (u: UnitData, t: string) => t === 'ALL' || typeOf(u) === t

  const typeCount = (t: string) => units.filter((u) => typeOk(u, t) && statusMatches(filterStatus, u.status)).length
  const statusCount = (s: string) => units.filter((u) => typeOk(u, filterType) && statusMatches(s, u.status)).length

  const q = query.trim().toLowerCase()
  const rows: UnitRow[] = units
    .filter((u) => statusMatches(filterStatus, u.status) && typeOk(u, filterType))
    .filter((u) => !q || [u.unitNumber, ...u.ownerNames, u.tenantNames ?? '', ...u.parkingSlots, ...u.vehicles].some((v) => v.toLowerCase().includes(q)))
    .map((unit) => ({ unit, buildingName: wing.name }))

  const applyFilters = (status: string, type: string) => {
    setFilterStatus(status)
    setTypeFilter(type)
    if (selected && !(statusMatches(status, selected.status) && typeOk(selected, type))) setSelectedId(null)
  }

  const toggle = (v: '3d' | 'table', label: React.ReactNode) => (
    <Button size="sm" variant={view === v ? 'primary' : 'secondary'} aria-pressed={view === v} onClick={() => setView(v)}>{label}</Button>
  )

  return (
    <div className="bv">
      <div className="flex justify-between items-center wrap gap-2 mb-3">
        <div role="group" aria-label="Switch view" className="segmented">
          {toggle('3d', <><Building2 /> 3D view</>)}
          {toggle('table', <><List /> Table</>)}
        </div>
      </div>

      <UnitFilters
        wings={wings}
        selectedWingIdx={selectedIdx}
        onSelectWing={(idx) => { setSelectedIdx(idx); setSelectedId(null); setTypeFilter('ALL') }}
        mode={mode}
        onMode={setMode}
        types={typesInWing}
        filters={{ status: filterStatus, type: filterType }}
        onStatus={(s) => applyFilters(s, typeFilter)}
        onType={(t) => applyFilters(filterStatus, t)}
        typeCount={typeCount}
        statusCount={statusCount}
      />

      <div className="bv-layout">
        <div className="bv-main">
          {view === 'table' ? (
            <UnitTableView rows={rows} query={query} onQuery={setQuery} selectedId={selectedId} onSelect={(u) => setSelectedId(u.id)} outerRef={stageRef} />
          ) : (
            <BuildingCanvas
              key={wing.id}
              outerRef={stageRef}
              wing={wing}
              mode={mode}
              title={wing.name}
              filterStatus={filterStatus}
              filterType={filterType}
              selectedUnitId={selectedId}
              onSelect={(u) => setSelectedId(u.id)}
              onClearFilters={() => { setFilterStatus('ALL'); setTypeFilter('ALL') }}
            />
          )}
        </div>

        {selected && (
          <div ref={panelRef} className="bv-panel-wrap">
            <UnitDetailPanel unit={selected} buildingName={wing.name} height={stageHeight} onClose={() => setSelectedId(null)} />
          </div>
        )}
      </div>
    </div>
  )
}
