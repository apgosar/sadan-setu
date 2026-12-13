'use client'

import { Upload } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, CardHeader, EmptyState } from '@/components/ui'
import DocumentList, { type DocumentRow } from './DocumentList'
import UploadDocumentModal, { type AttachTarget } from './UploadDocumentModal'

export type { DocumentRow }

/**
 * Every document of a unit in one list: the ones attached to a record (share certificate, chain agreement, rent
 * agreement ...) say which, and anything else (an NOC, a letter) is uploaded here.
 */
export default function DocumentsPanel({ unitId, documents, targets, canEdit }: { unitId: string; documents: DocumentRow[]; targets: AttachTarget[]; canEdit: boolean }) {
  const [uploading, setUploading] = useState(false)
  const attachedTo = (d: DocumentRow) => {
    if (!d.entityType) return null
    const t = targets.find((x) => x.entityType === d.entityType && x.entityId === d.entityId)
    return t ? `On ${t.label}` : null
  }

  return (
    <Card className="p-5">
      <CardHeader title="Documents" actions={canEdit ? <Button size="sm" variant="primary" onClick={() => setUploading(true)}><Upload /> Upload document</Button> : undefined} />
      <p className="text-sm text-muted mb-3">
        Every paper of the unit. Scans of a share certificate, chain agreement or rent agreement can also be attached on that record&apos;s card.
      </p>
      {documents.length === 0 ? (
        <EmptyState dashed>No documents uploaded yet</EmptyState>
      ) : (
        <DocumentList documents={documents} canEdit={canEdit} attachedTo={attachedTo} />
      )}
      {uploading && <UploadDocumentModal unitId={unitId} targets={targets} onClose={() => setUploading(false)} />}
    </Card>
  )
}
