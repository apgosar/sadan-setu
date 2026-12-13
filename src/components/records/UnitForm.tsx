'use client'

import { useState, type FormEvent } from 'react'
import { Alert, Button, Modal, PhoneField, SelectField, TextareaField, TextField, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { OCCUPANCY, UNIT_CATEGORIES } from '@/lib/status'

export interface UnitFormValues {
  id?: string
  buildingId: string
  unitNumber: string
  floorNumber: number
  category: string
  configuration: string
  carpetAreaSqft: number | null
  builtupAreaSqft: number | null
  agreementAreaSqft: number | null
  occupancy: string
  occupiedSince: string | Date | null
  billingName: string | null
  billingMobile: string | null
  openingBalancePaise: number
  notes: string | null
}

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))

/** Add or edit a unit: its number, floor, areas, who lives there and who gets the bills. */
export default function UnitForm({ unit, buildings, onClose, onSaved }: { unit: UnitFormValues; buildings: { id: string; name: string }[]; onClose: () => void; onSaved: (id: string) => void }) {
  const toast = useToast()
  const [v, setV] = useState({
    buildingId: unit.buildingId, unitNumber: unit.unitNumber, floorNumber: str(unit.floorNumber), category: unit.category, configuration: unit.configuration,
    carpetAreaSqft: str(unit.carpetAreaSqft), builtupAreaSqft: str(unit.builtupAreaSqft), agreementAreaSqft: str(unit.agreementAreaSqft),
    occupancy: unit.occupancy, occupiedSince: unit.occupiedSince ? new Date(unit.occupiedSince).toISOString().slice(0, 10) : '',
    billingName: str(unit.billingName), billingMobile: str(unit.billingMobile), openingBalance: unit.openingBalancePaise ? String(unit.openingBalancePaise / 100) : '', notes: str(unit.notes),
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((o) => ({ ...o, [k]: e.target.value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true); setError('')
    try {
      const res = unit.id
        ? await fetchJson(`/api/units/${unit.id}`, jsonRequest('PUT', v))
        : await fetchJson('/api/units', jsonRequest('POST', v))
      toast.success(unit.id ? 'Unit saved' : 'Unit added')
      onSaved(res.data.id)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={unit.id ? `Edit ${unit.unitNumber}` : 'Add a unit'} onClose={onClose} dismissible={!saving} size="lg"
      footer={<><Button onClick={onClose} disabled={saving}>Cancel</Button><Button variant="primary" type="submit" form="unit-form" loading={saving}>Save</Button></>}>
      <form id="unit-form" onSubmit={submit} className="form-grid">
        {error && <div className="form-span-all"><Alert variant="danger">{error}</Alert></div>}
        <SelectField label="Building" value={v.buildingId} onChange={set('buildingId')} required>
          {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </SelectField>
        <TextField label="Unit number" required value={v.unitNumber} onChange={set('unitNumber')} />
        <TextField label="Floor" hint="0 for ground, -1 for basement" type="number" required value={v.floorNumber} onChange={set('floorNumber')} />
        <SelectField label="Kind of unit" value={v.category} onChange={set('category')}>
          {UNIT_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </SelectField>
        <TextField label="Configuration" placeholder="2BHK" value={v.configuration} onChange={set('configuration')} />
        <TextField label="Carpet area (sq ft)" type="number" inputMode="decimal" step="any" value={v.carpetAreaSqft} onChange={set('carpetAreaSqft')} />
        <TextField label="Built-up area (sq ft)" type="number" inputMode="decimal" step="any" value={v.builtupAreaSqft} onChange={set('builtupAreaSqft')} />
        <TextField label="Area as per agreement (sq ft)" type="number" inputMode="decimal" step="any" value={v.agreementAreaSqft} onChange={set('agreementAreaSqft')} />
        <SelectField label="Who lives here" value={v.occupancy} onChange={set('occupancy')}>
          {Object.entries(OCCUPANCY).map(([value, s]) => <option key={value} value={value}>{s.label}</option>)}
        </SelectField>
        <TextField label="Since" type="date" value={v.occupiedSince} onChange={set('occupiedSince')} />
        <TextField label="Bills in the name of" hint="Leave blank to use the first owner" value={v.billingName} onChange={set('billingName')} />
        <PhoneField label="Bills sent on WhatsApp to" value={v.billingMobile} onValueChange={(nv) => setV((o) => ({ ...o, billingMobile: nv }))} />
        <TextField label="Dues brought forward (₹)" hint="From the old books; negative if paid in advance" type="number" inputMode="decimal" step="any" value={v.openingBalance} onChange={set('openingBalance')} />
        <TextareaField label="Notes" rows={2} wrapperClassName="form-span-all" value={v.notes} onChange={set('notes')} />
      </form>
    </Modal>
  )
}
