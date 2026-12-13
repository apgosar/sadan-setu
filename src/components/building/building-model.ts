import type { CSSProperties } from 'react'
import { UNIT_COLOR_STATUS, colorStatusLabel, type ColorMode } from '@/lib/status'
import type { BuildingView, UnitView } from '@/lib/building-view-types'

// ─── Data shapes the drawing works with ──────────────────────────────────────

/** A unit as drawn: its colour status for the chosen mode, and the shape of tile it gets. */
export interface UnitData extends Omit<UnitView, 'status'> {
  /** The colour status in the chosen "Colour by" mode */
  status: string
  statusByMode: UnitView['status']
  /** Tile shape: flats, shops and offices have their own; garages and anything else get the low hatched one */
  shape: 'FLAT' | 'SHOP' | 'OFFICE' | 'COMMON'
}

export interface FloorData {
  id: string
  floorNumber: number
  units: UnitData[]
}

export interface WingData {
  id: string
  name: string
  totalFloors: number
  floors: FloorData[]
}

const shapeOf = (category: string): UnitData['shape'] => (category === 'FLAT' || category === 'SHOP' || category === 'OFFICE' ? category : 'COMMON')

export const toUnitData = (u: UnitView, mode: ColorMode): UnitData => ({ ...u, status: u.status[mode], statusByMode: u.status, shape: shapeOf(u.category) })

/** A building of the society as floors of units, coloured for one mode. */
export function toWing(b: BuildingView, mode: ColorMode): WingData {
  const byFloor = new Map<number, UnitData[]>()
  for (const u of b.units) {
    const list = byFloor.get(u.floorNumber) ?? []
    list.push(toUnitData(u, mode))
    byFloor.set(u.floorNumber, list)
  }
  const floors = [...byFloor.entries()].sort((a, c) => a[0] - c[0]).map(([floorNumber, units]) => ({ id: `${b.id}:${floorNumber}`, floorNumber, units }))
  return { id: b.id, name: b.name, totalFloors: b.totalFloors, floors }
}

// ─── Colours and filters (labels and colours come from lib/status.ts so every screen agrees) ──

const DEFAULT_COLOR = { fill: '#1c1917', stroke: '#71717a', top: '#9ca3af', label: 'Unknown' }

export function getStatusColor(status: string) {
  const s = UNIT_COLOR_STATUS[status]
  return s ? { fill: s.fill, stroke: s.stroke, top: s.top, label: colorStatusLabel(status) } : DEFAULT_COLOR
}

export const statusMatches = (filter: string, status: string) => filter === 'ALL' || status === filter

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Custom properties that tint an element in a unit's status colour (read by building.css). */
export const tint = (status: string): CSSProperties => {
  const c = getStatusColor(status)
  return { '--tint-fill': c.fill, '--tint-stroke': c.stroke, '--tint-top': c.top } as CSSProperties
}
