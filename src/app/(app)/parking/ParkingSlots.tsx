'use client'

import Link from 'next/link'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Button, Card, CheckboxField, EmptyRow, FilterChips, Input, Modal, PageHeader, SelectField, Table, Td, TextField, useConfirm, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { PARKING_KINDS, parkingKindLabel } from '@/lib/status'

interface Row { id: string; code: string; location: string | null; kind: string; covered: boolean; notes: string | null; unit: { id: string; unitNumber: string } | null; vehicles: string[] }
type Show = 'all' | 'allotted' | 'free'

/** The society's parking slots: who each is allotted to and which vehicles park there. Allotting is done on the unit's page. */
export default function ParkingSlots({ rows, canManage }: { rows: Row[]; canManage: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()
  const [show, setShow] = useState<Show>('all')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Row | 'new' | null>(null)

  const q = query.trim().toLowerCase()
  const shown = rows
    .filter((r) => show === 'all' || (show === 'allotted' ? !!r.unit : !r.unit))
    .filter((r) => !q || [r.code, r.location ?? '', r.unit?.unitNumber ?? '', ...r.vehicles].some((v) => v.toLowerCase().includes(q)))

  async function remove(r: Row) {
    if (!(await confirm({ title: `Delete slot ${r.code}?`, message: r.unit ? `It is allotted to ${r.unit.unitNumber}; the allotment is deleted too.` : 'The slot is removed from the society\'s list.', confirmLabel: 'Delete slot', danger: true }))) return
    try {
      await fetchJson(`/api/parking-slots/${r.id}`, { method: 'DELETE' })
      toast.success('Slot deleted')
      router.refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <>
      <PageHeader subtitle="Allot a slot to a unit from the unit's page, under Parking & vehicles" actions={canManage ? <Button variant="primary" onClick={() => setEditing('new')}><Plus /> Add slots</Button> : undefined} />
      <Card flush>
        <div className="toolbar">
          <Input type="search" className="search-input" aria-label="Search parking" placeholder="Slot, unit or vehicle no." value={query} onChange={(e) => setQuery(e.target.value)} />
          <FilterChips<Show> label="Show" value={show} onChange={setShow} options={[
            { value: 'all', label: `All (${rows.length})` },
            { value: 'allotted', label: `Allotted (${rows.filter((r) => r.unit).length})` },
            { value: 'free', label: `Free (${rows.filter((r) => !r.unit).length})` },
          ]} />
        </div>
        <Table stack>
          <thead><tr><th>Slot</th><th>Where</th><th>Type</th><th>Allotted to</th><th>Vehicles</th>{canManage && <th />}</tr></thead>
          <tbody>
            {shown.length === 0 && <EmptyRow colSpan={canManage ? 6 : 5}>{rows.length === 0 ? 'No parking slots yet' : 'No slots match'}</EmptyRow>}
            {shown.map((r) => (
              <tr key={r.id}>
                <Td label="Slot" lead className="font-semibold">{r.code}</Td>
                <Td label="Where">{r.location ?? '—'}{r.covered ? '' : ' (open)'}</Td>
                <Td label="Type">{parkingKindLabel(r.kind)}</Td>
                <Td label="Allotted to">{r.unit ? <Link href={`/units/${r.unit.id}?tab=parking`}>{r.unit.unitNumber}</Link> : <span className="text-muted">Free</span>}</Td>
                <Td label="Vehicles">{r.vehicles.join(', ') || '—'}</Td>
                {canManage && (
                  <Td label="">
                    <span className="flex gap-1">
                      <Button size="sm" variant="ghost" icon aria-label={`Edit ${r.code}`} onClick={() => setEditing(r)}><Pencil /></Button>
                      <Button size="sm" variant="ghost" icon aria-label={`Delete ${r.code}`} onClick={() => remove(r)}><Trash2 /></Button>
                    </span>
                  </Td>
                )}
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      {editing && <SlotForm slot={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); router.refresh() }} />}
    </>
  )
}

/** One slot, or a numbered run of them ("P" 1 to 40 gives P1 … P40). */
function SlotForm({ slot, onClose, onSaved }: { slot: Row | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [code, setCode] = useState(slot?.code ?? '')
  const [to, setTo] = useState('')
  const [location, setLocation] = useState(slot?.location ?? '')
  const [kind, setKind] = useState(slot?.kind ?? 'CAR')
  const [covered, setCovered] = useState(slot?.covered ?? true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const range = (): string[] => {
    const m = code.trim().match(/^(.*?)(\d+)$/)
    const end = Number(to)
    if (slot || !to || !m || !Number.isInteger(end) || end < Number(m[2])) return [code]
    const out: string[] = []
    for (let n = Number(m[2]); n <= Math.min(end, Number(m[2]) + 499); n++) out.push(`${m[1]}${n}`)
    return out
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true); setError('')
    const codes = range()
    try {
      for (const c of codes) {
        const body = { code: c, location, kind, covered }
        if (slot) await fetchJson(`/api/parking-slots/${slot.id}`, jsonRequest('PUT', body))
        else await fetchJson('/api/parking-slots', jsonRequest('POST', body))
      }
      toast.success(slot ? 'Slot saved' : `${codes.length} slot${codes.length === 1 ? '' : 's'} added`)
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={slot ? `Edit slot ${slot.code}` : 'Add parking slots'} onClose={onClose} dismissible={!saving}
      footer={<><Button onClick={onClose} disabled={saving}>Cancel</Button><Button variant="primary" type="submit" form="slot-form" loading={saving}>{slot ? 'Save' : `Add ${range().length} slot${range().length === 1 ? '' : 's'}`}</Button></>}>
      <form id="slot-form" onSubmit={submit} className="form-grid">
        {error && <div className="form-span-all"><Alert variant="danger">{error}</Alert></div>}
        <TextField label={slot ? 'Slot number' : 'Slot number (or the first of a run)'} placeholder="P1" required value={code} onChange={(e) => setCode(e.target.value)} />
        {!slot && <TextField label="Up to number (optional)" hint="40 adds P1 to P40" type="number" value={to} onChange={(e) => setTo(e.target.value)} />}
        <TextField label="Where" placeholder="Stilt, Podium 1, Open" value={location} onChange={(e) => setLocation(e.target.value)} />
        <SelectField label="Type" value={kind} onChange={(e) => setKind(e.target.value)}>
          {PARKING_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
        </SelectField>
        <div className="form-span-all"><CheckboxField label="Covered" checked={covered} onChange={(e) => setCovered(e.target.checked)} /></div>
      </form>
    </Modal>
  )
}
