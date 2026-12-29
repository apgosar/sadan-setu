'use client'

import { FileSpreadsheet, FileText } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Button, ButtonLink, SelectField, TextField } from '@/components/ui'

interface Year { label: string; from: string; to: string }

/** The dates a report is for, and its Excel and PDF buttons. The files are of the dates shown, not of unapplied ones. */
export default function ReportControls({ report, takes, from, to, years, account }: { report: string; takes: 'period' | 'date' | 'nothing'; from: string; to: string; years: Year[]; account?: string }) {
  const router = useRouter()
  const [v, setV] = useState({ from, to })
  const [busy, setBusy] = useState(false)
  const only = account ? `&account=${account}` : ''
  const query = takes === 'nothing' ? '' : takes === 'date' ? `to=${to}` : `from=${from}&to=${to}`
  const go = (next: { from: string; to: string }) => {
    setBusy(true); setV(next)
    router.push(`/reports/${report}?${takes === 'date' ? `to=${next.to}` : `from=${next.from}&to=${next.to}`}${only}`)
    setBusy(false)
  }
  const year = years.find((y) => y.from === from && y.to === to)

  return (
    <div className="report-controls">
      {takes !== 'nothing' && (
        <form className="report-dates" onSubmit={(e: FormEvent) => { e.preventDefault(); go(v) }}>
          {takes === 'period' && (
            <>
              <SelectField label="Year" value={year?.label ?? ''} onChange={(e) => { const y = years.find((x) => x.label === e.target.value); if (y) go(y) }}>
                {!year && <option value="">Other dates</option>}
                {years.map((y) => <option key={y.label} value={y.label}>{y.label}</option>)}
              </SelectField>
              <TextField label="From" type="date" required value={v.from} onChange={(e) => setV((o) => ({ ...o, from: e.target.value }))} />
            </>
          )}
          <TextField label={takes === 'date' ? 'As on' : 'To'} type="date" required value={v.to} onChange={(e) => setV((o) => ({ ...o, to: e.target.value }))} />
          <Button type="submit" loading={busy}>Show</Button>
        </form>
      )}
      <div className="flex gap-2 wrap">
        <ButtonLink variant="primary" href={`/api/reports/${report}?format=xlsx&${query}${only}`} download><FileSpreadsheet /> Excel</ButtonLink>
        <ButtonLink href={`/api/reports/${report}?format=pdf&${query}${only}`} target="_blank" rel="noreferrer"><FileText /> PDF</ButtonLink>
      </div>
    </div>
  )
}
