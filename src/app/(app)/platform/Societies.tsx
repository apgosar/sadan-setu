'use client'

import { Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Badge, Button, Card, EmptyRow, Modal, PageHeader, PhoneField, SelectField, Table, Td, TextareaField, TextField, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { ROLE_LABELS, SOCIETY_ROLES } from '@/lib/roles'

interface Row { id: string; name: string; city: string; code: string; units: number; bearers: number; isActive: boolean }

export default function Societies({ rows, currentId }: { rows: Row[]; currentId: string | null }) {
  const router = useRouter()
  const toast = useToast()
  const [adding, setAdding] = useState(false)

  async function open(id: string) {
    try {
      await fetchJson('/api/session/society', jsonRequest('POST', { societyId: id }))
      router.push('/dashboard')
      router.refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <>
      <PageHeader actions={<Button variant="primary" onClick={() => setAdding(true)}><Plus /> Add society</Button>} />
      <Card flush>
        <Table stack>
          <thead><tr><th>Society</th><th>Code</th><th>Units</th><th>Office bearers</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <EmptyRow colSpan={5}>No societies yet</EmptyRow>}
            {rows.map((r) => (
              <tr key={r.id}>
                <Td label="Society" lead className="font-semibold">{r.name}<div className="text-xs text-muted">{r.city}</div></Td>
                <Td label="Code">{r.code}</Td>
                <Td label="Units">{r.units}</Td>
                <Td label="Office bearers">{r.bearers}</Td>
                <Td label="">{r.id === currentId ? <Badge variant="info">Open now</Badge> : <Button size="sm" onClick={() => open(r.id)}>Open</Button>}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      {adding && <AddSociety onClose={() => setAdding(false)} onSaved={() => { setAdding(false); router.refresh() }} />}
    </>
  )
}

function AddSociety({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [s, setS] = useState({ name: '', registrationNumber: '', address: '', city: 'Mumbai', state: 'Maharashtra', pincode: '' })
  const [b, setB] = useState({ name: '', mobile: '', email: '', role: 'SECRETARY' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true); setError('')
    try {
      await fetchJson('/api/platform/societies', jsonRequest('POST', { society: s, firstBearer: b }))
      toast.success(`${s.name} added. ${b.name} can now sign in and add the rest`)
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title="Add a society" onClose={onClose} dismissible={!saving} size="lg"
      footer={<><Button onClick={onClose} disabled={saving}>Cancel</Button><Button variant="primary" type="submit" form="society-form" loading={saving}>Add society</Button></>}>
      <form id="society-form" onSubmit={submit} className="form-grid">
        {error && <div className="form-span-all"><Alert variant="danger">{error}</Alert></div>}
        <TextField label="Society name" required wrapperClassName="form-span-all" value={s.name} onChange={(e) => setS((o) => ({ ...o, name: e.target.value }))} />
        <TextField label="Registration no." value={s.registrationNumber} onChange={(e) => setS((o) => ({ ...o, registrationNumber: e.target.value }))} />
        <TextField label="Pincode" inputMode="numeric" value={s.pincode} onChange={(e) => setS((o) => ({ ...o, pincode: e.target.value }))} />
        <TextareaField label="Address" required rows={2} wrapperClassName="form-span-all" value={s.address} onChange={(e) => setS((o) => ({ ...o, address: e.target.value }))} />
        <TextField label="City" required value={s.city} onChange={(e) => setS((o) => ({ ...o, city: e.target.value }))} />
        <TextField label="State" value={s.state} onChange={(e) => setS((o) => ({ ...o, state: e.target.value }))} />
        <div className="form-span-all label-caps mt-2">First office bearer (adds the others)</div>
        <TextField label="Name" required value={b.name} onChange={(e) => setB((o) => ({ ...o, name: e.target.value }))} />
        <PhoneField label="Mobile (WhatsApp)" required value={b.mobile} onValueChange={(m) => setB((o) => ({ ...o, mobile: m }))} />
        <TextField label="Email (optional)" type="email" value={b.email} onChange={(e) => setB((o) => ({ ...o, email: e.target.value }))} />
        <SelectField label="Role" value={b.role} onChange={(e) => setB((o) => ({ ...o, role: e.target.value }))}>
          {SOCIETY_ROLES.filter((r) => r === 'CHAIRMAN' || r === 'SECRETARY').map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </SelectField>
      </form>
    </Modal>
  )
}
