'use client'

import { Camera, CircleCheck, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Button, Modal, SelectField, TextField } from '@/components/ui'
import { errorMessage, fetchJson } from '@/lib/client/api'
import { DOCUMENT_KINDS, documentKindLabel, type DocumentKind } from '@/lib/status'

/** A record of the unit a document can be attached to (a share certificate, a chain agreement ...). */
export interface AttachTarget {
  entityType: string
  entityId: string
  /** "Share certificate no. 12" */
  label: string
  /** The kinds of paper that belong on it (lib/record-kinds.ts) */
  kinds: readonly DocumentKind[]
}

interface Props {
  /** The unit the document is for; or give `uploadUrl` for a document that is not a unit's (a redevelopment proposal's) */
  unitId?: string
  uploadUrl?: string
  /** The kinds of paper offered when there is no `target` (default: a unit's papers) */
  kinds?: readonly DocumentKind[]
  /** Attach to this record. Without it the dialog asks what the document belongs to (`targets`), or files it under the unit. */
  target?: AttachTarget
  targets?: AttachTarget[]
  onClose: () => void
}

const UNIT_KINDS = DOCUMENT_KINDS.map((k) => k.value).filter((k) => !k.startsWith('REDEV_'))

/**
 * Upload one document or several. On a phone "Take photo" opens the camera; the dialog stays open after each upload,
 * so the pages of a long agreement can be photographed one after another. Several files can be chosen at once.
 */
export default function UploadDocumentModal({ unitId, uploadUrl, kinds: kindsProp, target, targets = [], onClose }: Props) {
  const router = useRouter()
  const kinds = target?.kinds ?? kindsProp ?? UNIT_KINDS
  const [kind, setKind] = useState<string>(kinds[0])
  const [belongsTo, setBelongsTo] = useState('')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [uploaded, setUploaded] = useState<string[]>([])
  const fileInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)

  const choices = targets.filter((t) => t.kinds.includes(kind as DocumentKind))
  const chosen = target ?? choices.find((t) => `${t.entityType}:${t.entityId}` === belongsTo)
  const needsTitle = kind === 'OTHER'

  async function upload(files: FileList | null) {
    if (!files || files.length === 0) return
    if (needsTitle && !title.trim()) { setError('Say what this document is in the title'); return }
    setBusy(true); setError('')
    const base = title.trim() || documentKindLabel(kind)
    let done = uploaded.length
    try {
      for (const file of Array.from(files)) {
        const form = new FormData()
        form.set('file', file)
        form.set('kind', kind)
        // The pages of one document keep its name, numbered from the second one on
        form.set('title', done > 0 || files.length > 1 ? `${base} (${done + 1})` : base)
        if (chosen) { form.set('entityType', chosen.entityType); form.set('entityId', chosen.entityId) }
        await fetchJson(uploadUrl ?? `/api/units/${unitId}/documents`, { method: 'POST', body: form })
        done += 1
        setUploaded((old) => [...old, file.name || `Photo ${done}`])
      }
      router.refresh()
    } catch (err) {
      setError(errorMessage(err))
      if (done > uploaded.length) router.refresh()
    } finally {
      setBusy(false)
      if (fileInput.current) fileInput.current.value = ''
      if (cameraInput.current) cameraInput.current.value = ''
    }
  }

  const changeKind = (value: string) => {
    setKind(value)
    setUploaded([])
    if (!targets.some((t) => `${t.entityType}:${t.entityId}` === belongsTo && t.kinds.includes(value as DocumentKind))) setBelongsTo('')
  }

  return (
    <Modal
      title={target ? 'Attach document' : 'Upload document'}
      subtitle={target?.label}
      onClose={onClose}
      dismissible={!busy}
      footer={<Button variant={uploaded.length ? 'primary' : 'secondary'} onClick={onClose} disabled={busy}>{uploaded.length ? 'Done' : 'Cancel'}</Button>}
    >
      <div className="form-grid">
        {error && <div className="form-span-all"><Alert variant="danger">{error}</Alert></div>}
        <SelectField label="Document" value={kind} onChange={(e) => changeKind(e.target.value)} wrapperClassName="form-span-all">
          {kinds.map((k) => <option key={k} value={k}>{documentKindLabel(k)}</option>)}
        </SelectField>
        {!target && choices.length > 0 && (
          <SelectField label="Belongs to" value={belongsTo} onChange={(e) => setBelongsTo(e.target.value)} wrapperClassName="form-span-all">
            <option value="">The unit in general</option>
            {choices.map((t) => <option key={`${t.entityType}:${t.entityId}`} value={`${t.entityType}:${t.entityId}`}>{t.label}</option>)}
          </SelectField>
        )}
        <TextField
          label={needsTitle ? 'Title' : 'Title (optional)'}
          required={needsTitle}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={needsTitle ? 'For example Society NOC for loan' : documentKindLabel(kind)}
          wrapperClassName="form-span-all"
        />
        <div className="form-span-all flex gap-2 wrap">
          <Button variant="primary" loading={busy} onClick={() => cameraInput.current?.click()}><Camera /> {uploaded.length ? 'Take next page' : 'Take photo'}</Button>
          <Button loading={busy} onClick={() => fileInput.current?.click()}><Upload /> Choose files</Button>
        </div>
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => upload(e.target.files)} />
        <input ref={fileInput} type="file" accept="application/pdf,image/*" multiple hidden onChange={(e) => upload(e.target.files)} />
        <p className="form-span-all text-xs text-muted">PDF or photo, up to 15 MB each. Photograph a long agreement page by page, or upload its PDF scan.</p>
        {uploaded.length > 0 && (
          <ul className="form-span-all uploaded-list">
            {uploaded.map((name, i) => <li key={i}><CircleCheck aria-hidden="true" /> {name}</li>)}
          </ul>
        )}
      </div>
    </Modal>
  )
}
