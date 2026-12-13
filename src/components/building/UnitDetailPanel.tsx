'use client'

import { ArrowRight, Car, CircleAlert, FileBadge, Home, ParkingSquare, User, X } from 'lucide-react'
import { ButtonLink } from '@/components/ui'
import { formatDate, formatRupees } from '@/lib/format'
import { formatPhone } from '@/lib/phone'
import { categoryLabel, colorStatusLabel, COLOR_MODES, occupancyLabel } from '@/lib/status'
import { floorLabel } from '@/lib/structure'
import { tint, type UnitData } from './building-model'

interface Props {
  unit: UnitData
  buildingName: string
  /** Height to match the building view on desktop; ignored when the panel sits below it. */
  height: number | null
  onClose: () => void
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="kv-row"><span className="kv-label">{label}</span><span className="kv-value">{children}</span></div>
)

/** The unit picked in the building or the table: who owns it, who lives there, parking, dues and what to check, with the way into its full record. */
export default function UnitDetailPanel({ unit, buildingName, height, onClose }: Props) {
  const style = { ...tint(unit.status), ...(height ? { '--bv-panel-h': `${height}px` } : {}) } as React.CSSProperties
  const names = unit.certificateNames.length > 0 ? unit.certificateNames : unit.ownerNames

  return (
    <aside className="bv-panel" style={style} aria-label={`Unit ${unit.unitNumber}`}>
      <div className="bv-panel-head">
        <div>
          <div className="bv-panel-unit">{unit.unitNumber}</div>
          <div className="bv-panel-wing">{buildingName} · {floorLabel(unit.floorNumber)}</div>
        </div>
        <button type="button" className="bv-panel-close" onClick={onClose} aria-label="Close unit details"><X aria-hidden="true" /></button>
      </div>

      <div className="bv-panel-body">
        <div className="flex wrap gap-2">
          {COLOR_MODES.map((m) => (
            <span key={m.value} className="bv-status-pill" style={tint(unit.statusByMode[m.value])}>{colorStatusLabel(unit.statusByMode[m.value])}</span>
          ))}
        </div>

        <div className="kv-list">
          <Row label="Type">{[categoryLabel(unit.category), unit.configuration].filter(Boolean).join(' · ')}</Row>
          {unit.carpetAreaSqft ? <Row label="Carpet area">{unit.carpetAreaSqft} sq ft</Row> : null}
          {unit.builtupAreaSqft ? <Row label="Built-up area">{unit.builtupAreaSqft} sq ft</Row> : null}
        </div>

        <div className="bv-box">
          <div className="label-caps mb-2"><FileBadge /> Share certificate</div>
          {names.length > 0 ? (
            <ol className="name-list">{names.map((n) => <li key={n}>{n}</li>)}</ol>
          ) : <div className="text-sm text-muted">No owner recorded</div>}
          {unit.ownerMobile && <div className="text-sm text-secondary mt-1"><User /> {formatPhone(unit.ownerMobile)}</div>}
        </div>

        <div className="bv-box">
          <div className="label-caps mb-2"><Home /> Who lives here</div>
          <div className="text-sm">{occupancyLabel(unit.occupancyType)}</div>
          {unit.tenantNames && <div className="text-sm mt-1">Tenant: <strong>{unit.tenantNames}</strong></div>}
          {unit.rentEndDate && <div className="text-sm text-secondary">Rent agreement till {formatDate(unit.rentEndDate)}</div>}
        </div>

        <div className="kv-list">
          <Row label="Parking">{unit.parkingSlots.length > 0 ? <><ParkingSquare /> {unit.parkingSlots.join(', ')}</> : <span className="text-muted">None allotted</span>}</Row>
          <Row label="Vehicles">{unit.vehicles.length > 0 ? <><Car /> {unit.vehicles.join(', ')}</> : <span className="text-muted">None</span>}</Row>
          <Row label="Dues">{unit.duesPaise > 0 ? <span className="text-warning">{formatRupees(unit.duesPaise / 100)}</span> : 'Nil'}</Row>
        </div>

        {unit.warnings.length > 0 && (
          <div className="bv-box">
            <div className="label-caps mb-2"><CircleAlert /> To check ({unit.warnings.length})</div>
            <ul className="warning-list">{unit.warnings.map((w) => <li key={w.code} className={w.severity === 'missing' ? 'is-missing' : undefined}>{w.message}</li>)}</ul>
          </div>
        )}

        <ButtonLink href={`/units/${unit.id}`} variant="primary" block>View unit details <ArrowRight /></ButtonLink>
      </div>
    </aside>
  )
}
