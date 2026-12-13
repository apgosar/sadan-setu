'use client'

import { FileText, Image as ImageIcon, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { Button, cn, useConfirm, useToast } from '@/components/ui'
import { errorMessage, fetchJson } from '@/lib/client/api'
import { formatDate } from '@/lib/format'
import { documentKindLabel } from '@/lib/status'

export interface DocumentRow {
  id: string
  kind: string
  title: string
  mimeType: string
  sizeBytes: number
  createdAt: string | Date
  entityType: string | null
  entityId: string | null
}

const size = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)

/**
 * A list of uploaded files: tap one to open it, with a delete button for those who may edit. `attachedTo` adds the
 * record a file belongs to (on the Documents tab). `compact` is the shorter row used inside a record's card.
 */
export default function DocumentList({ documents, canEdit, attachedTo, compact }: {
  documents: DocumentRow[]
  canEdit: boolean
  attachedTo?: (doc: DocumentRow) => string | null
  compact?: boolean
}) {
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()

  async function remove(doc: DocumentRow) {
    if (!(await confirm({ title: 'Delete document?', message: `${doc.title} will be deleted. This cannot be undone.`, confirmLabel: 'Delete', danger: true }))) return
    try {
      await fetchJson(`/api/documents/${doc.id}`, { method: 'DELETE' })
      toast.success('Deleted')
      router.refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <ul className={cn('doc-list', compact && 'doc-list-compact')}>
      {documents.map((d) => {
        const on = attachedTo?.(d)
        return (
          <li key={d.id} className="doc-row">
            <a href={`/api/documents/${d.id}`} target="_blank" rel="noreferrer" className="doc-link">
              {d.mimeType === 'application/pdf' ? <FileText aria-hidden="true" /> : <ImageIcon aria-hidden="true" />}
              <span className="min-w-0">
                <span className="doc-title truncate">{d.title}</span>
                <span className="doc-meta">
                  {compact ? `${formatDate(d.createdAt)} · ${size(d.sizeBytes)}` : `${documentKindLabel(d.kind)} · ${formatDate(d.createdAt)} · ${size(d.sizeBytes)}`}
                </span>
                {on && <span className="doc-meta">{on}</span>}
              </span>
            </a>
            {canEdit && <Button size="sm" variant="ghost" icon aria-label={`Delete ${d.title}`} onClick={() => remove(d)}><Trash2 /></Button>}
          </li>
        )
      })}
    </ul>
  )
}
