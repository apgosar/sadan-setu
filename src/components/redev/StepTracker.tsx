'use client'

import { useState } from 'react'
import FormModal from '@/components/forms/FormModal'
import AttachedDocuments from '@/components/records/AttachedDocuments'
import type { DocumentRow } from '@/components/records/DocumentList'
import { Alert, Button, Card, StatusBadge } from '@/components/ui'
import { formatDate } from '@/lib/format'
import { stepState, type RedevStepDef } from '@/lib/redev/steps'

interface Step extends RedevStepDef { status: string; dueDate: string | null; doneOn: string | null; note: string | null; documents: DocumentRow[] }

/** The legal steps in order: what each needs, by when, done or not, and its papers. */
export default function StepTracker({ steps, today, canEdit }: { steps: Step[]; today: string; canEdit: boolean }) {
  const [dialog, setDialog] = useState<{ step: Step; to: 'DONE' | 'TODO' | 'NOT_NEEDED' } | null>(null)
  const [papers, setPapers] = useState<string | null>(null)
  const next = steps.find((s) => s.status === 'TODO')
  const done = steps.filter((s) => s.status !== 'TODO').length
  return (
    <>
      <Alert variant="info" className="mb-4">A guide from published summaries of the Government of Maharashtra&apos;s order of 30 September 2026 (section 79A). Confirm each step with the society&apos;s lawyer before acting on it.</Alert>
      <Card className="p-5 mb-5">
        <h2 className="card-title">{next ? `Next: ${next.title}` : 'Every step is done'}</h2>
        <p className="text-muted">{done} of {steps.length} done{next?.dueDate && ` · due ${formatDate(next.dueDate)}`}</p>
      </Card>
      {[...new Set(steps.map((s) => s.stage))].map((stage) => (
        <section key={stage} className="mb-5">
          <h3 className="card-title mb-3">{stage}</h3>
          {steps.filter((s) => s.stage === stage).map((s) => (
            <Card key={s.key} className="p-5 mb-3">
              <div className="flex justify-between gap-3 wrap"><h4 className="font-semibold">{s.title}</h4><StatusBadge kind="redevStep" status={stepState(s, today)} /></div>
              <p className="text-sm text-muted mt-2">{s.about}</p>
              {(s.doneOn || (s.status === 'TODO' && s.dueDate)) && <p className="text-sm mt-2">{s.doneOn ? `Done on ${formatDate(s.doneOn)}` : `Due ${formatDate(s.dueDate!)}`}</p>}
              {s.note && <p className="quote pre-wrap mt-3">{s.note}</p>}
              <div className="flex gap-2 wrap mt-3">
                {canEdit && s.status === 'TODO' && <Button size="sm" variant={s === next ? 'primary' : 'secondary'} onClick={() => setDialog({ step: s, to: 'DONE' })}>Mark done</Button>}
                {canEdit && s.status === 'TODO' && <Button size="sm" onClick={() => setDialog({ step: s, to: 'TODO' })}>Due date and note</Button>}
                {canEdit && s.status === 'TODO' && <Button size="sm" variant="ghost" onClick={() => setDialog({ step: s, to: 'NOT_NEEDED' })}>Not needed</Button>}
                {canEdit && s.status !== 'TODO' && <Button size="sm" variant="ghost" onClick={() => setDialog({ step: s, to: 'TODO' })}>Open again</Button>}
                <Button size="sm" variant="ghost" aria-expanded={papers === s.key} onClick={() => setPapers(papers === s.key ? null : s.key)}>Papers ({s.documents.length})</Button>
              </div>
              {papers === s.key && <div className="mt-3"><AttachedDocuments on="redevStep" id={s.key} title="Papers" kinds={['REDEV_PAPER', 'MEETING_NOTICE', 'MEETING_MINUTES', 'ATTENDANCE', 'FILING_PROOF', 'OTHER']} empty="Upload the papers of this step" documents={s.documents} canEdit={canEdit} /></div>}
            </Card>
          ))}
        </section>
      ))}
      {dialog && (
        <FormModal title={dialog.to === 'DONE' ? 'Mark done' : dialog.to === 'NOT_NEEDED' ? 'Not needed' : dialog.step.status === 'TODO' ? 'Due date and note' : 'Open again'} subtitle={dialog.step.title} url={`/api/redev-steps/${dialog.step.key}`} method="PUT" extra={{ status: dialog.to }}
          initial={{ doneOn: today, dueDate: dialog.step.dueDate ?? '', note: dialog.step.note ?? '' }} onClose={() => setDialog(null)}
          fields={[
            ...(dialog.to === 'DONE' ? [{ key: 'doneOn', label: 'Done on', type: 'date' as const, required: true }] : dialog.to === 'TODO' ? [{ key: 'dueDate', label: 'Due by', type: 'date' as const }] : []),
            { key: 'note', label: dialog.to === 'NOT_NEEDED' ? 'Why it is not needed' : 'Note', type: 'textarea', rows: 3 },
          ]} />
      )}
    </>
  )
}
