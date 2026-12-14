'use client'

import { Upload } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, CardHeader, EmptyState } from '@/components/ui'
import DocumentList, { type DocumentRow } from '@/components/records/DocumentList'
import UploadDocumentModal from '@/components/records/UploadDocumentModal'

const KINDS = ['REDEV_OFFER', 'REDEV_DRAWINGS', 'OTHER'] as const

/** The developer's papers for a proposal: the offer letter, plans and anything else. */
export default function ProposalDocuments({ proposalId, documents, canEdit }: { proposalId: string; documents: DocumentRow[]; canEdit: boolean }) {
  const [uploading, setUploading] = useState(false)
  return (
    <Card className="p-5 mb-4">
      <CardHeader title="Offer papers" actions={canEdit ? <Button size="sm" onClick={() => setUploading(true)}><Upload /> Upload</Button> : undefined} />
      {documents.length === 0
        ? <EmptyState dashed>{canEdit ? 'Upload the developer\'s offer letter so the committee can check the terms against it' : 'No papers uploaded yet'}</EmptyState>
        : <DocumentList documents={documents} canEdit={canEdit} />}
      {uploading && <UploadDocumentModal uploadUrl={`/api/redev-proposals/${proposalId}/documents`} kinds={KINDS} onClose={() => setUploading(false)} />}
    </Card>
  )
}
