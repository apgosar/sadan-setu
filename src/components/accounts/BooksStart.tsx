'use client'

import { useState } from 'react'
import { Button, Card, EmptyState } from '@/components/ui'
import FormModal from '@/components/forms/FormModal'

/** Before the accounts are set up: what it does, and the day to start from. */
export default function BooksStart({ day, canEdit }: { day: string; canEdit: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <Card>
      <EmptyState title="The accounts are not set up yet">
        <p className="mb-4">Members&apos; bills and payments go into the books by themselves. You add what the society pays, other money it receives, and the balances it started with. The balance sheet, income and expenditure and the auditor&apos;s file are made from that.</p>
        {canEdit && <Button variant="primary" onClick={() => setOpen(true)}>Set up the accounts</Button>}
      </EmptyState>
      {open && (
        <FormModal title="Set up the accounts" size="sm" url="/api/accounts/books" method="PUT" submitLabel="Set up" done="Accounts ready" intro="The usual accounts of a housing society are added. You can rename them and add your own."
          fields={[{ key: 'booksStartDate', label: 'Books start on', type: 'date', required: true, hint: 'Best is 1 April, with the balances from the last audited balance sheet' }]} initial={{ booksStartDate: day }} onClose={() => setOpen(false)} />
      )}
    </Card>
  )
}
