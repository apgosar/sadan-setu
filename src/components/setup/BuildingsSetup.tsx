'use client'

import { Building2, Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Button, Card, CardHeader, CheckboxField, EmptyState, Modal, SelectField, TextField, useConfirm, useToast } from '@/components/ui'
import UnitForm from '@/components/records/UnitForm'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { generateUnits, GeneratorSchema } from '@/lib/structure'
import { UNIT_CATEGORIES } from '@/lib/status'

interface BuildingRow { id: string; name: string; totalFloors: number; unitCount: number }

const EMPTY = { name: '', totalFloors: '7', unitsPerFloor: '4', groundFloorUnits: '0', groundFloorCategory: 'SHOP', prefixWithBuilding: true, configuration: '2BHK', carpetAreaSqft: '' }

/** The society's buildings: add one with its units laid out in one go, rename it, add a single unit, or delete an empty one. */
export default function BuildingsSetup({ buildings }: { buildings: BuildingRow[] }) {
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()
  const [adding, setAdding] = useState(false)
  const [renaming, setRenaming] = useState<BuildingRow | null>(null)
  const [addingUnit, setAddingUnit] = useState(false)

  async function remove(b: BuildingRow) {
    if (!(await confirm({ title: `Delete ${b.name}?`, message: `${b.name} and its ${b.unitCount} units are deleted. Only possible while no unit has owners, documents, bills or payments.`, confirmLabel: 'Delete building', danger: true }))) return
    try {
      await fetchJson(`/api/buildings/${b.id}`, { method: 'DELETE' })
      toast.success('Building deleted')
      router.refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <Card className="p-5 mb-6">
      <CardHeader title={<><Building2 /> Buildings and units</>} actions={
        <>
          {buildings.length > 0 && <Button size="sm" onClick={() => setAddingUnit(true)}><Plus /> Add one unit</Button>}
          <Button size="sm" variant="primary" onClick={() => setAdding(true)}><Plus /> Add building</Button>
        </>
      } />
      {buildings.length === 0 ? (
        <EmptyState dashed>Add the first building or wing: say how many floors and flats a floor, and every unit is created for you</EmptyState>
      ) : (
        <ul className="doc-list">
          {buildings.map((b) => (
            <li key={b.id} className="doc-row">
              <span className="min-w-0">
                <span className="doc-title">{b.name}</span>
                <span className="doc-meta">{b.totalFloors} floors · {b.unitCount} units</span>
              </span>
              <span className="flex gap-1">
                <Button size="sm" variant="ghost" icon aria-label={`Rename ${b.name}`} onClick={() => setRenaming(b)}><Pencil /></Button>
                <Button size="sm" variant="ghost" icon aria-label={`Delete ${b.name}`} onClick={() => remove(b)}><Trash2 /></Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {adding && <AddBuilding onClose={() => setAdding(false)} onSaved={() => { setAdding(false); router.refresh() }} />}
      {renaming && <RenameBuilding building={renaming} onClose={() => setRenaming(null)} onSaved={() => { setRenaming(null); router.refresh() }} />}
      {addingUnit && (
        <UnitForm
          unit={{ buildingId: buildings[0].id, unitNumber: '', floorNumber: 1, category: 'FLAT', configuration: '', carpetAreaSqft: null, builtupAreaSqft: null, agreementAreaSqft: null, occupancy: 'OWNER_OCCUPIED', occupiedSince: null, billingName: null, billingMobile: null, openingBalancePaise: 0, notes: null }}
          buildings={buildings}
          onClose={() => setAddingUnit(false)}
          onSaved={(id) => { setAddingUnit(false); router.push(`/units/${id}`) }}
        />
      )}
    </Card>
  )
}

function AddBuilding({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [v, setV] = useState(EMPTY)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setV((o) => ({ ...o, [k]: e.target.value }))

  // The same generator the server runs, so the preview is exactly what will be created
  const preview = useMemo(() => {
    const parsed = GeneratorSchema.safeParse({ ...v, name: v.name || 'A' })
    return parsed.success ? generateUnits(parsed.data) : []
  }, [v])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true); setError('')
    try {
      const res = await fetchJson('/api/buildings', jsonRequest('POST', v))
      toast.success(`${res.data.name} added with ${res.data.unitCount} units`)
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const sample = preview.length > 6 ? [...preview.slice(0, 3).map((u) => u.unitNumber), '…', ...preview.slice(-2).map((u) => u.unitNumber)] : preview.map((u) => u.unitNumber)

  return (
    <Modal title="Add a building" subtitle="Units are numbered floor by floor: 101, 102 … on the first floor" onClose={onClose} dismissible={!saving} size="lg"
      footer={<><Button onClick={onClose} disabled={saving}>Cancel</Button><Button variant="primary" type="submit" form="building-form" loading={saving}>Add building with {preview.length} units</Button></>}>
      <form id="building-form" onSubmit={submit} className="form-grid">
        {error && <div className="form-span-all"><Alert variant="danger">{error}</Alert></div>}
        <TextField label="Building or wing name" placeholder="A" required value={v.name} onChange={set('name')} />
        <TextField label="Floors above ground" type="number" required value={v.totalFloors} onChange={set('totalFloors')} />
        <TextField label="Flats on each floor" type="number" required value={v.unitsPerFloor} onChange={set('unitsPerFloor')} />
        <TextField label="Typical configuration" placeholder="2BHK" value={v.configuration} onChange={set('configuration')} />
        <TextField label="Typical carpet area (sq ft)" hint="Change any unit later" type="number" inputMode="decimal" value={v.carpetAreaSqft} onChange={set('carpetAreaSqft')} />
        <TextField label="Units on the ground floor" type="number" value={v.groundFloorUnits} onChange={set('groundFloorUnits')} />
        <SelectField label="Ground floor units are" value={v.groundFloorCategory} onChange={set('groundFloorCategory')}>
          {UNIT_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}s</option>)}
        </SelectField>
        <div className="form-span-all"><CheckboxField label="Put the building name in front of each number (A-101)" checked={v.prefixWithBuilding} onChange={(e) => setV((o) => ({ ...o, prefixWithBuilding: e.target.checked }))} /></div>
        <div className="form-span-all text-sm text-muted">{preview.length} units: {sample.join(', ')}</div>
      </form>
    </Modal>
  )
}

function RenameBuilding({ building, onClose, onSaved }: { building: BuildingRow; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [name, setName] = useState(building.name)
  const [floors, setFloors] = useState(String(building.totalFloors))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true); setError('')
    try {
      await fetchJson(`/api/buildings/${building.id}`, jsonRequest('PUT', { name, totalFloors: floors }))
      toast.success('Saved')
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }
  return (
    <Modal title={`Edit ${building.name}`} onClose={onClose} dismissible={!saving} size="sm"
      footer={<><Button onClick={onClose} disabled={saving}>Cancel</Button><Button variant="primary" type="submit" form="rename-form" loading={saving}>Save</Button></>}>
      <form id="rename-form" onSubmit={submit} className="flex dir-col gap-4">
        {error && <Alert variant="danger">{error}</Alert>}
        <TextField label="Name" required value={name} onChange={(e) => setName(e.target.value)} />
        <TextField label="Floors above ground" type="number" required value={floors} onChange={(e) => setFloors(e.target.value)} />
      </form>
    </Modal>
  )
}
