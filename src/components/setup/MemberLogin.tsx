'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Card, CardHeader, SwitchField, useConfirm, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'

/** Letting members sign in, and how many of them could. */
export default function MemberLogin({ on, units, withMobile, signedIn }: { on: boolean; units: number; withMobile: number; signedIn: number }) {
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  async function change() {
    if (!on && !(await confirm({ title: 'Let members sign in?', message: `Owners on record can sign in with their mobile number and a WhatsApp code. ${withMobile} of ${units} units have one. Check that the numbers are right first: whoever has the number sees that unit's bills and payments.`, confirmLabel: 'Turn on' }))) return
    setBusy(true)
    try { await fetchJson('/api/society/members', jsonRequest('PUT', { memberLoginOn: !on })); toast.success(on ? 'Members can no longer sign in' : 'Members can sign in now'); router.refresh() } catch (err) { toast.error(errorMessage(err)) } finally { setBusy(false) }
  }
  return (
    <Card className="p-5 mb-5">
      <CardHeader title="Members' sign-in" actions={<SwitchField onLabel="On" offLabel="Off" aria-label="Members can sign in" checked={on} disabled={busy} onChange={change} />} />
      <p className="text-muted">Members see their own bills, receipts, notices and complaints, in English or Marathi, and nothing of other units. {withMobile} of {units} units have an owner&apos;s mobile number on record{on && `; ${signedIn} ${signedIn === 1 ? 'member has' : 'members have'} signed in`}.</p>
    </Card>
  )
}
