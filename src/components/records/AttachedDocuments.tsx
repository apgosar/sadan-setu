'use client'

import { Upload } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, CardHeader, EmptyState } from '@/components/ui'
import type { AttachableType } from '@/lib/documents'
import type { DocumentKind } from '@/lib/status'
import DocumentList, { type DocumentRow } from './DocumentList'
import UploadDocumentModal from './UploadDocumentModal'

/** The papers of a proposal, a meeting, a letter ...: the list, and uploading for those who may. */
export default function AttachedDocuments({ on, id, title, kinds, empty, documents, canEdit }: {
  on: AttachableType; id: string; title: string; kinds: readonly DocumentKind[]
  /** What to upload here, for those who may */
  empty: string
  documents: DocumentRow[]; canEdit: boolean
}) {
  const [uploading, setUploading] = useState(false)
  return (
    <Card className="p-5 mb-4">
      <CardHeader title={title} actions={canEdit ? <Button size="sm" onClick={() => setUploading(true)}><Upload /> Upload</Button> : undefined} />
      {documents.length === 0
        ? <EmptyState dashed>{canEdit ? empty : 'No papers uploaded yet'}</EmptyState>
        : <DocumentList documents={documents} canEdit={canEdit} />}
      {uploading && <UploadDocumentModal uploadUrl={`/api/attachments/${on}/${id}`} kinds={kinds} onClose={() => setUploading(false)} />}
    </Card>
  )
}
