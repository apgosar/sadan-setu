'use client'

import { useState } from 'react'
import FormModal from '@/components/forms/FormModal'
import { Button } from '@/components/ui'
import type { ConsentView } from '@/lib/redev/consent'
import { REDEV_CONSENT, REDEV_VOTES } from '@/lib/status'

const options = (of: Record<string, { label: string }>) => Object.entries(of).map(([value, s]) => ({ value, label: s.label }))

/** A vote or a written consent for the chosen units; what is left empty stays as it was. */
export function RecordConsent({ units, onDone, onClose }: { units: Pick<ConsentView, 'id' | 'unitNumber'>[]; onDone?: () => void; onClose: () => void }) {
  const names = units.slice(0, 8).map((u) => u.unitNumber).join(', ')
  return (
    <FormModal title="Record vote or consent" subtitle={units.length > 8 ? `${names} and ${units.length - 8} more` : names} url="/api/redev-consents" extra={{ unitIds: units.map((u) => u.id) }} done="Recorded" onDone={onDone} onClose={onClose}
      intro="What you leave empty is not changed."
      fields={[
        { key: 'vote', label: 'Vote at the meeting', type: 'select', half: true, options: [...options(REDEV_VOTES), { value: 'NONE', label: 'Clear the vote' }] }, { key: 'votedOn', label: 'Date of the meeting', type: 'date', half: true },
        { key: 'consent', label: 'Written consent', type: 'select', half: true, options: options(REDEV_CONSENT) }, { key: 'consentOn', label: 'Date on the consent', type: 'date', half: true },
        { key: 'note', label: 'Note', type: 'textarea', rows: 2 },
      ]} />
  )
}

/** The same, for one unit, from its own page */
export default function RecordConsentButton({ unit }: { unit: Pick<ConsentView, 'id' | 'unitNumber'> }) {
  const [open, setOpen] = useState(false)
  return <><Button variant="primary" size="sm" onClick={() => setOpen(true)}>Record vote or consent</Button>{open && <RecordConsent units={[unit]} onClose={() => setOpen(false)} />}</>
}
