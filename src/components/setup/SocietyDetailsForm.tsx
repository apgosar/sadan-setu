'use client'

import { Landmark } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Button, Card, CardHeader, TextareaField, TextField, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'

const KEYS = ['name', 'registrationNumber', 'registrationDate', 'address', 'city', 'state', 'pincode', 'pan', 'gstin', 'email', 'contactNumbers', 'bankName', 'bankAccountName', 'bankAccountNumber', 'bankIfsc', 'upiId'] as const
type Key = (typeof KEYS)[number]

/** The society's own details: printed on bills and receipts, and used in letters. */
export default function SocietyDetailsForm({ society }: { society: Record<string, unknown> }) {
  const router = useRouter()
  const toast = useToast()
  const [v, setV] = useState<Record<Key, string>>(() => Object.fromEntries(KEYS.map((k) => {
    const raw = society[k]
    return [k, raw instanceof Date || (k === 'registrationDate' && raw) ? new Date(raw as string).toISOString().slice(0, 10) : raw == null ? '' : String(raw)]
  })) as Record<Key, string>)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const field = (k: Key, label: string, extra: Record<string, unknown> = {}) => (
    <TextField label={label} value={v[k]} onChange={(e) => setV((o) => ({ ...o, [k]: e.target.value }))} {...extra} />
  )

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true); setError('')
    try {
      await fetchJson('/api/society', jsonRequest('PUT', v))
      toast.success('Society details saved')
      router.refresh()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="p-5">
      <CardHeader title={<><Landmark /> Society details</>} />
      <form onSubmit={submit} className="form-grid">
        {error && <div className="form-span-all"><Alert variant="danger">{error}</Alert></div>}
        {field('name', 'Society name', { required: true, wrapperClassName: 'form-span-all' })}
        {field('registrationNumber', 'Registration no.')}
        {field('registrationDate', 'Registered on', { type: 'date' })}
        <TextareaField label="Address" required rows={2} wrapperClassName="form-span-all" value={v.address} onChange={(e) => setV((o) => ({ ...o, address: e.target.value }))} />
        {field('city', 'City', { required: true })}
        {field('state', 'State')}
        {field('pincode', 'Pincode', { inputMode: 'numeric' })}
        {field('email', 'Email', { type: 'email' })}
        {field('contactNumbers', 'Office phone numbers', { wrapperClassName: 'form-span-all' })}
        {field('pan', 'PAN')}
        {field('gstin', 'GSTIN')}
        <div className="form-span-all label-caps mt-2">Bank details printed on bills</div>
        {field('bankName', 'Bank')}
        {field('bankAccountName', 'Account name')}
        {field('bankAccountNumber', 'Account number')}
        {field('bankIfsc', 'IFSC')}
        {field('upiId', 'UPI ID')}
        <div className="form-span-all"><Button type="submit" variant="primary" loading={saving}>Save details</Button></div>
      </form>
    </Card>
  )
}
