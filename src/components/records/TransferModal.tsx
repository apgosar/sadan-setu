'use client'

import { useState, type FormEvent } from 'react'
import { Alert, Button, CheckboxField, Modal, SelectField, TextareaField, TextField, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { TRANSFER_REASONS } from '@/lib/status'

/** Record a change of names on a share certificate (sale, transmission, gift ...). The history stays with the certificate. */
export default function TransferModal({ certificate, onClose, onSaved }: { certificate: { id: string; certificateNo: string; holderNames: string[] }; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [toNames, setToNames] = useState(certificate.holderNames.join('\n'))
  const [reason, setReason] = useState('SALE')
  const [transferDate, setTransferDate] = useState(new Date().toISOString().slice(0, 10))
  const [resolutionDate, setResolutionDate] = useState('')
  const [transferPremium, setTransferPremium] = useState('')
  const [notes, setNotes] = useState('')
  const [updateOwners, setUpdateOwners] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true); setError('')
    try {
      await fetchJson(`/api/certificates/${certificate.id}/transfer`, jsonRequest('POST', {
        toNames: toNames.split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
        reason, transferDate, resolutionDate, transferPremium: transferPremium || 0, notes, updateOwners,
      }))
      toast.success('Transfer recorded')
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={`Transfer share certificate ${certificate.certificateNo}`} subtitle={`Now in the name of ${certificate.holderNames.join(', ')}`} onClose={onClose} dismissible={!saving} size="lg"
      footer={<><Button onClick={onClose} disabled={saving}>Cancel</Button><Button variant="primary" type="submit" form="transfer-form" loading={saving}>Record transfer</Button></>}>
      <form id="transfer-form" onSubmit={submit} className="form-grid">
        {error && <div className="form-span-all"><Alert variant="danger">{error}</Alert></div>}
        <TextareaField label="New names on the certificate" hint="One name per line, in the order to be printed" required rows={3} wrapperClassName="form-span-all" value={toNames} onChange={(e) => setToNames(e.target.value)} />
        <SelectField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)}>
          {TRANSFER_REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </SelectField>
        <TextField label="Transfer date" type="date" required value={transferDate} onChange={(e) => setTransferDate(e.target.value)} />
        <TextField label="Committee resolution date" type="date" value={resolutionDate} onChange={(e) => setResolutionDate(e.target.value)} />
        <TextField label="Transfer premium (₹)" type="number" inputMode="decimal" value={transferPremium} onChange={(e) => setTransferPremium(e.target.value)} />
        <TextareaField label="Notes" rows={2} wrapperClassName="form-span-all" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <div className="form-span-all"><CheckboxField label="Update the unit's owners to match" hint="Owners not on the certificate any more get an end date; new names are added as owners" checked={updateOwners} onChange={(e) => setUpdateOwners(e.target.checked)} /></div>
      </form>
    </Modal>
  )
}
