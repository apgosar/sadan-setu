'use client'

import { Ban, FileText } from 'lucide-react'
import { useState } from 'react'
import { Button, ButtonLink } from '@/components/ui'
import FormModal from '@/components/forms/FormModal'

export default function VoucherActions({ id, number, canCancel }: { id: string; number: string; canCancel: boolean }) {
  const [cancelling, setCancelling] = useState(false)
  return (
    <>
      {canCancel && <Button variant="ghost" onClick={() => setCancelling(true)}><Ban /> Cancel voucher</Button>}
      <ButtonLink href={`/api/vouchers/${id}/pdf`} target="_blank" rel="noreferrer"><FileText /> PDF</ButtonLink>
      {cancelling && (
        <FormModal title="Cancel voucher" subtitle={number} size="sm" url={`/api/vouchers/${id}`} method="PATCH" submitLabel="Cancel voucher" danger done="Voucher cancelled" intro="It leaves the books and stays listed with the reason. Then make a new one with the right details."
          fields={[{ key: 'cancelReason', label: 'Why', required: true }]} onClose={() => setCancelling(false)} />
      )}
    </>
  )
}
