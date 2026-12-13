'use client'

import Link from 'next/link'
import { FilePlus2, Settings } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Button, ButtonLink, Card, EmptyRow, EmptyState, Modal, PageHeader, StatusBadge, Table, Td, TextField, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { formatDate, formatPaise } from '@/lib/format'
import { addDays, isoDay, periodFor } from '@/lib/billing/periods'

interface Row { id: string; label: string; status: string; billDate: string; dueDate: string; bills: number; chargesPaise: number; totalDuePaise: number; sent: number }

/** Every bill run of the society, newest first, and the start of a new one. */
export default function BillRuns({ rows, canBill, headCount, cycle, dueDays, suggested }: {
  rows: Row[]; canBill: boolean; headCount: number; cycle: string; dueDays: number; suggested: { start: string; label: string }
}) {
  const [making, setMaking] = useState(false)
  const draft = rows.find((r) => r.status === 'DRAFT')

  return (
    <>
      <PageHeader
        subtitle="Make the bills of a period, check them, issue them and send them on WhatsApp"
        actions={canBill ? (
          <>
            <ButtonLink href="/billing/settings"><Settings /> Bill heads and settings</ButtonLink>
            <Button variant="primary" disabled={headCount === 0 || !!draft} onClick={() => setMaking(true)}><FilePlus2 /> Make bills for {suggested.label}</Button>
          </>
        ) : undefined}
      />
      {canBill && headCount === 0 && (
        <Alert variant="info" className="mb-4">First set up the bill heads: service charges, sinking fund, repairs fund and the rest. <Link href="/billing/settings">Set up bill heads</Link></Alert>
      )}
      {draft && <Alert variant="warning" className="mb-4">The bills for {draft.label} are a draft. <Link href={`/billing/${draft.id}`}>Check and issue them</Link></Alert>}

      <Card flush>
        <Table stack>
          <thead><tr><th>Period</th><th>Bill date</th><th>Due by</th><th className="text-right">Bills</th><th className="text-right">Charges</th><th className="text-right">Total payable</th><th>Status</th><th>WhatsApp</th></tr></thead>
          <tbody>
            {rows.length === 0 && <EmptyRow colSpan={8}><EmptyState title="No bills yet">The first bills will appear here once they are made.</EmptyState></EmptyRow>}
            {rows.map((r) => (
              <tr key={r.id}>
                <Td label="Period" lead><Link href={`/billing/${r.id}`} className="font-semibold">{r.label}</Link></Td>
                <Td label="Bill date">{formatDate(r.billDate)}</Td>
                <Td label="Due by">{formatDate(r.dueDate)}</Td>
                <Td label="Bills" className="text-right">{r.bills}</Td>
                <Td label="Charges" className="text-right amount">{formatPaise(r.chargesPaise)}</Td>
                <Td label="Total payable" className="text-right amount">{formatPaise(r.totalDuePaise)}</Td>
                <Td label="Status"><StatusBadge kind="run" status={r.status} /></Td>
                <Td label="WhatsApp">{r.status === 'ISSUED' ? `${r.sent} of ${r.bills} sent` : '—'}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      {making && <NewRun cycle={cycle} dueDays={dueDays} suggested={suggested} onClose={() => setMaking(false)} />}
    </>
  )
}

function NewRun({ cycle, dueDays, suggested, onClose }: { cycle: string; dueDays: number; suggested: { start: string; label: string }; onClose: () => void }) {
  const router = useRouter()
  const toast = useToast()
  const today = isoDay(new Date())
  const [month, setMonth] = useState(suggested.start.slice(0, 7))
  const firstDay = `${month}-01`
  const period = month ? periodFor(cycle, new Date(firstDay)) : null
  const [billDate, setBillDate] = useState(suggested.start > today ? suggested.start : today)
  const [dueDate, setDueDate] = useState(isoDay(addDays(new Date(billDate), dueDays)))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const changeBillDate = (value: string) => {
    setBillDate(value)
    if (value) setDueDate(isoDay(addDays(new Date(value), dueDays)))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true); setError('')
    try {
      const res = await fetchJson<{ data: { id: string } }>('/api/bill-runs', jsonRequest('POST', { periodStart: firstDay, billDate, dueDate }))
      toast.success('Draft bills made. Check them before issuing')
      router.push(`/billing/${res.data.id}`)
    } catch (err) {
      setError(errorMessage(err))
      setSaving(false)
    }
  }

  return (
    <Modal title="Make bills" onClose={onClose} dismissible={!saving}
      footer={<><Button onClick={onClose} disabled={saving}>Cancel</Button><Button variant="primary" type="submit" form="new-run" loading={saving}>Make draft bills</Button></>}>
      <form id="new-run" onSubmit={submit} className="form-grid">
        {error && <div className="form-span-all"><Alert variant="danger">{error}</Alert></div>}
        <TextField label="Period" type="month" required value={month} onChange={(e) => setMonth(e.target.value)} hint={period ? `Bills for ${period.label}` : undefined} wrapperClassName="form-span-all" />
        <TextField label="Bill date" type="date" required value={billDate} onChange={(e) => changeBillDate(e.target.value)} />
        <TextField label="Due by" type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        <p className="form-span-all text-sm text-muted">A draft bill is made for every unit from the bill heads, with unpaid dues and interest as on the bill date. Nothing counts until you issue them.</p>
      </form>
    </Modal>
  )
}
