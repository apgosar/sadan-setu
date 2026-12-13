'use client'

import { Download, FileSpreadsheet, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Button, Card, CardHeader, StepBar, useToast } from '@/components/ui'
import { errorMessage, fetchJson } from '@/lib/client/api'

interface Preview { units: number; buildings: string[]; problems: { row: number; message: string }[]; problemCount: number }

/** Download the template, fill it in, check it (row-by-row problems), then import it in one go. */
export default function ImportUnits() {
  const router = useRouter()
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function send(mode: 'preview' | 'import', f: File) {
    const form = new FormData()
    form.set('file', f)
    return fetchJson(`/api/import?mode=${mode}`, { method: 'POST', body: form })
  }

  async function choose(f: File | undefined) {
    if (!f) return
    setFile(f); setPreview(null); setError(''); setBusy(true)
    try {
      setPreview((await send('preview', f)).data)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  async function runImport() {
    if (!file) return
    setBusy(true); setError('')
    try {
      const { data } = await send('import', file)
      toast.success(`Imported: ${data.created} new units, ${data.updated} updated`)
      router.push('/buildings')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const step = preview ? (preview.problemCount === 0 ? 2 : 1) : 0

  return (
    <Card className="p-5">
      <CardHeader title={<><FileSpreadsheet /> Load the society from Excel</>} />
      <div className="mb-5"><StepBar steps={['Fill the template', 'Check the file', 'Import']} step={step} /></div>
      <ol className="steps-text">
        <li>Download the template. It has one row per unit, with columns for owners, share certificate, nominee, tenant, parking and vehicles. A second sheet explains each column.</li>
        <li>Fill it in (or paste from your existing register), and choose the file. Every row is checked first; nothing is saved yet.</li>
        <li>When there are no problems, import. Importing the same file again updates the units instead of adding them twice.</li>
      </ol>
      <div className="flex gap-2 wrap mb-4">
        <a className="btn btn-secondary" href="/api/import/template"><Download /> Download template</a>
        <Button variant="primary" loading={busy && !preview} onClick={() => input.current?.click()}><Upload /> Choose Excel file</Button>
        <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => choose(e.target.files?.[0])} />
      </div>
      {error && <Alert variant="danger">{error}</Alert>}
      {preview && (
        <div className="flex dir-col gap-3">
          <Alert variant={preview.problemCount === 0 ? 'success' : 'warning'}>
            {file?.name}: {preview.units} units in {preview.buildings.length} building{preview.buildings.length === 1 ? '' : 's'} ({preview.buildings.join(', ')}).
            {preview.problemCount > 0 ? ` ${preview.problemCount} problem${preview.problemCount === 1 ? '' : 's'} to fix first.` : ' Ready to import.'}
          </Alert>
          {preview.problems.length > 0 && (
            <ul className="problem-list">
              {preview.problems.map((p, i) => <li key={i}><strong>Row {p.row}:</strong> {p.message}</li>)}
              {preview.problemCount > preview.problems.length && <li>… and {preview.problemCount - preview.problems.length} more</li>}
            </ul>
          )}
          {preview.problemCount === 0 && <div><Button variant="primary" loading={busy} onClick={runImport}>Import {preview.units} units</Button></div>}
        </div>
      )}
    </Card>
  )
}
