'use client'

import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Badge, Button, Card, CheckboxField, EmptyRow, Modal, PageHeader, PhoneField, SelectField, StatusBadge, Table, Td, TextField, useConfirm, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { formatPhone } from '@/lib/phone'
import { ROLE_BADGES, ROLE_DESCRIPTIONS, ROLE_LABELS, SOCIETY_ROLES, normalizeRole } from '@/lib/roles'

interface Row { id: string; userId: string; name: string; mobile: string; email: string | null; role: string; designation: string | null; isActive: boolean }

/** The people who run the society and what each may do. They sign in with a code sent to their WhatsApp. */
export default function OfficeBearers({ rows, myId }: { rows: Row[]; myId: string }) {
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()
  const [editing, setEditing] = useState<Row | 'new' | null>(null)

  async function remove(r: Row) {
    if (!(await confirm({ title: `Remove ${r.name}?`, message: `${r.name} will no longer be able to sign in to this society.`, confirmLabel: 'Remove', danger: true }))) return
    try {
      await fetchJson(`/api/office-bearers/${r.id}`, { method: 'DELETE' })
      toast.success('Removed')
      router.refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <>
      <PageHeader subtitle="Office bearers sign in with their mobile number and a code sent on WhatsApp" actions={<Button variant="primary" onClick={() => setEditing('new')}><Plus /> Add office bearer</Button>} />
      <Card flush>
        <Table stack>
          <thead><tr><th>Name</th><th>Mobile</th><th>Role</th><th>Status</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <EmptyRow colSpan={5}>No office bearers</EmptyRow>}
            {rows.map((r) => {
              const role = normalizeRole(r.role)
              return (
                <tr key={r.id}>
                  <Td label="Name" lead className="font-semibold">{r.name}{r.userId === myId && <Badge variant="info" className="ml-2">You</Badge>}{r.designation && <div className="text-xs text-muted">{r.designation}</div>}</Td>
                  <Td label="Mobile">{formatPhone(r.mobile)}</Td>
                  <Td label="Role"><span className={`badge ${ROLE_BADGES[role]}`}>{ROLE_LABELS[role]}</span></Td>
                  <Td label="Status"><StatusBadge kind="active" status={r.isActive ? 'ACTIVE' : 'INACTIVE'} /></Td>
                  <Td label="">
                    <span className="flex gap-1">
                      <Button size="sm" variant="ghost" icon aria-label={`Edit ${r.name}`} onClick={() => setEditing(r)}><Pencil /></Button>
                      <Button size="sm" variant="ghost" icon aria-label={`Remove ${r.name}`} onClick={() => remove(r)}><Trash2 /></Button>
                    </span>
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      </Card>
      {editing && <BearerForm row={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); router.refresh() }} />}
    </>
  )
}

function BearerForm({ row, onClose, onSaved }: { row: Row | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [v, setV] = useState({ name: row?.name ?? '', mobile: row?.mobile ?? '', email: row?.email ?? '', role: row?.role ?? 'COMMITTEE', designation: row?.designation ?? '', isActive: row?.isActive ?? true })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true); setError('')
    try {
      if (row) await fetchJson(`/api/office-bearers/${row.id}`, jsonRequest('PUT', v))
      else await fetchJson('/api/office-bearers', jsonRequest('POST', v))
      toast.success(row ? 'Saved' : `${v.name} added. They can sign in with a WhatsApp code`)
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={row ? `Edit ${row.name}` : 'Add office bearer'} onClose={onClose} dismissible={!saving}
      footer={<><Button onClick={onClose} disabled={saving}>Cancel</Button><Button variant="primary" type="submit" form="bearer-form" loading={saving}>Save</Button></>}>
      <form id="bearer-form" onSubmit={submit} className="form-grid">
        {error && <div className="form-span-all"><Alert variant="danger">{error}</Alert></div>}
        <TextField label="Name" required wrapperClassName="form-span-all" value={v.name} onChange={(e) => setV((o) => ({ ...o, name: e.target.value }))} />
        <PhoneField label="Mobile (WhatsApp)" required disabled={!!row} hint={row ? 'The mobile number is how they sign in, so it cannot be changed here' : undefined} value={v.mobile} onValueChange={(m) => setV((o) => ({ ...o, mobile: m }))} />
        <TextField label="Email (optional)" type="email" value={v.email} onChange={(e) => setV((o) => ({ ...o, email: e.target.value }))} />
        <SelectField label="Role" value={v.role} hint={ROLE_DESCRIPTIONS[normalizeRole(v.role)]} onChange={(e) => setV((o) => ({ ...o, role: e.target.value }))}>
          {SOCIETY_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </SelectField>
        <TextField label="Designation (optional)" placeholder="Hon. Secretary" value={v.designation} onChange={(e) => setV((o) => ({ ...o, designation: e.target.value }))} />
        <div className="form-span-all"><CheckboxField label="Active" hint="Untick when their term ends; the history stays" checked={v.isActive} onChange={(e) => setV((o) => ({ ...o, isActive: e.target.checked }))} /></div>
      </form>
    </Modal>
  )
}
