'use client'

import { FileSpreadsheet, Lock, LockOpen, Pencil, Plus, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Alert, Badge, Button, ButtonLink, Card, CardHeader, Modal, PageHeader, SelectField, StatCard, Table, Td, useConfirm, useToast } from '@/components/ui'
import FormModal, { type FormField } from '@/components/forms/FormModal'
import { ACCOUNT_TYPE_NAMES, ACCOUNT_TYPES, isLasting } from '@/lib/accounts/chart'
import { downloadFromApi, errorMessage, fetchJson } from '@/lib/client/api'
import { formatCurrency, formatDate, formatPaise } from '@/lib/format'

/** Amounts are on the account's usual side: a fund of ₹5 lakh is +5 lakh */
interface Row { id: string; name: string; type: string; heading: string; systemKey: string | null; moneyKind: string | null; isActive: boolean; openingPaise: number; balancePaise: number }
interface Head { id: string; name: string; accountId: string; account: string }
interface Year { label: string; from: string; to: string }
type Dialog = { kind: 'account'; row: Row | null } | { kind: 'head'; head: Head } | { kind: 'start' | 'lock' | 'pack' } | null

export default function AccountsBoard({ accounts, heads, start, lockedTo, lockDay, years, summary, differencePaise, canEdit, canUnlock }: {
  accounts: Row[]; heads: Head[]; start: string; lockedTo: string | null; lockDay: string; years: Year[]
  summary: { bankPaise: number; cashPaise: number; incomePaise: number; expensePaise: number }; differencePaise: number; canEdit: boolean; canUnlock: boolean
}) {
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()
  const [dialog, setDialog] = useState<Dialog>(null)
  const close = () => setDialog(null)
  const row = dialog?.kind === 'account' ? dialog.row : null

  async function call(url: string, message: string) {
    try { await fetchJson(url, { method: 'DELETE' }); toast.success(message); router.refresh() } catch (err) { toast.error(errorMessage(err)) }
  }
  const remove = async (a: Row) => { if (await confirm({ title: 'Delete account?', message: `${a.name} will be deleted.`, confirmLabel: 'Delete', danger: true })) await call(`/api/accounts/${a.id}`, 'Account deleted') }
  const unlock = async () => { if (await confirm({ title: 'Unlock the accounts?', message: 'Entries in the audited years can then be added and changed. The change history keeps a record of this.', confirmLabel: 'Unlock', danger: true })) await call('/api/accounts/lock', 'Accounts unlocked') }

  const accountFields = (r: Row | null): FormField[] => [
    { key: 'name', label: 'Name', required: true },
    ...(r?.systemKey ? [] : [
      { key: 'type', label: 'Kind', type: 'select' as const, required: true, options: ACCOUNT_TYPES },
      { key: 'moneyKind', label: 'Holds money', type: 'select' as const, options: [{ value: '', label: 'No' }, { value: 'BANK', label: 'Bank account' }, { value: 'CASH', label: 'Cash' }] },
    ]),
    { key: 'heading', label: 'Listed under', placeholder: 'Current assets', hint: 'The heading in the balance sheet' },
    ...(r && (!isLasting(r.type) || r.systemKey === 'MEMBERS') ? [] : [{ key: 'opening', label: `Balance on ${formatDate(start)} (₹)`, type: 'number' as const, hint: 'What it stood at. A minus for the other side, such as an overdrawn bank account' }]),
    ...(r && !r.systemKey ? [{ key: 'isActive', label: 'In use', type: 'checkbox' as const }] : []),
  ]

  return (
    <>
      <PageHeader subtitle={`Books from ${formatDate(start)}${lockedTo ? `, locked up to ${formatDate(lockedTo)}` : ''}`}
        actions={<>
          <Button onClick={() => setDialog({ kind: 'pack' })}><FileSpreadsheet /> Auditor&apos;s file</Button>
          {canEdit && <ButtonLink variant="primary" href="/vouchers/new"><Plus /> New voucher</ButtonLink>}
        </>} />
      {differencePaise !== 0 && <Alert variant="warning" className="mb-4">The balances the books start with differ by {formatPaise(Math.abs(differencePaise))}. Enter the opening balance of each account from the last audited balance sheet: funds and liabilities must add up to the assets.</Alert>}
      <div className="grid grid-tiles gap-4 mb-4">
        <StatCard label="In the bank" value={formatCurrency(summary.bankPaise / 100, 0)} href="/reports/cash-book" note="by the books" />
        <StatCard label="Cash in hand" value={formatCurrency(summary.cashPaise / 100, 0)} href="/reports/cash-book" />
        <StatCard label="Income this year" value={formatCurrency(summary.incomePaise / 100, 0)} href="/reports/income-expenditure" />
        <StatCard label="Spent this year" value={formatCurrency(summary.expensePaise / 100, 0)} href="/reports/income-expenditure" />
      </div>
      <Card className="p-5 mb-4">
        <CardHeader title="Statements" />
        <div className="flex gap-2 wrap">
          {[['income-expenditure', 'Income and expenditure'], ['balance-sheet', 'Balance sheet'], ['receipts-payments', 'Receipts and payments'], ['trial-balance', 'Trial balance'], ['ledger', 'Ledger'], ['bank-reconciliation', 'Bank reconciliation']].map(([key, label]) => <ButtonLink key={key} size="sm" href={`/reports/${key}`}>{label}</ButtonLink>)}
        </div>
      </Card>
      <Card flush className="mb-4">
        <Table stack>
          <thead><tr><th>Account</th><th>Listed under</th><th className="text-right">At the start</th><th className="text-right">Now</th><th /></tr></thead>
          <tbody>
            {ACCOUNT_TYPES.flatMap((t) => [
              <tr key={t.value} className="report-group"><td colSpan={5}>{ACCOUNT_TYPE_NAMES[t.value]}</td></tr>,
              ...accounts.filter((a) => a.type === t.value).map((a) => (
                <tr key={a.id}>
                  <Td lead><Link href={`/reports/ledger?account=${a.id}`} className="font-semibold">{a.name}</Link>{!a.isActive && <> <Badge>Not in use</Badge></>}</Td>
                  <Td label="Listed under" className={a.heading ? undefined : 'report-blank'}>{a.heading}</Td>
                  <Td label="At the start" className={`text-right amount${a.openingPaise ? '' : ' report-blank'}`}>{a.openingPaise ? formatPaise(a.openingPaise) : ''}</Td>
                  <Td label="Now" className="text-right amount">{formatPaise(a.balancePaise)}</Td>
                  <Td label="" className={canEdit ? undefined : 'report-blank'}>
                    {canEdit && (
                      <span className="flex gap-1 justify-end">
                        <Button size="sm" variant="ghost" icon aria-label={`Change ${a.name}`} onClick={() => setDialog({ kind: 'account', row: a })}><Pencil /></Button>
                        {!a.systemKey && !a.balancePaise && !a.openingPaise && <Button size="sm" variant="ghost" icon aria-label={`Delete ${a.name}`} onClick={() => remove(a)}><Trash2 /></Button>}
                      </span>
                    )}
                  </Td>
                </tr>
              )),
            ])}
          </tbody>
        </Table>
        {canEdit && <div className="p-4"><Button onClick={() => setDialog({ kind: 'account', row: null })}><Plus /> Add account</Button></div>}
      </Card>
      {heads.length > 0 && (
        <Card className="p-5 mb-4">
          <CardHeader title="Where each charge on the bills goes" />
          {heads.map((h) => (
            <div key={h.id} className="pick-row">
              <span><span className="font-semibold">{h.name}</span><span className="text-sm text-muted block">{h.account}</span></span>
              {canEdit && <Button size="sm" onClick={() => setDialog({ kind: 'head', head: h })}>Change</Button>}
            </div>
          ))}
        </Card>
      )}
      {canEdit && (
        <Card className="p-5">
          <CardHeader title="After the audit" />
          <p className="text-sm text-muted mb-3">Lock a year once it is audited. Bills, payments and vouchers dated in it can then not be added or changed.</p>
          <div className="flex gap-2 wrap">
            <Button onClick={() => setDialog({ kind: 'lock' })}><Lock /> Lock up to a date</Button>
            {lockedTo && canUnlock && <Button variant="ghost" onClick={unlock}><LockOpen /> Unlock</Button>}
            {!lockedTo && <Button variant="ghost" onClick={() => setDialog({ kind: 'start' })}>Change the start date</Button>}
          </div>
        </Card>
      )}

      {dialog?.kind === 'account' && (
        <FormModal title={row ? 'Change account' : 'Add account'} subtitle={row?.name} url={row ? `/api/accounts/${row.id}` : '/api/accounts'} method={row ? 'PUT' : 'POST'} fields={accountFields(row)}
          intro={row?.systemKey === 'MEMBERS' ? 'What members owed at the start is worked out from the units\' own accounts.' : undefined}
          initial={row ? { name: row.name, type: row.type, heading: row.heading, moneyKind: row.moneyKind ?? '', opening: row.openingPaise ? String(row.openingPaise / 100) : '', isActive: row.isActive } : { type: 'EXPENSE' }}
          extra={row?.systemKey ? { type: row.type, moneyKind: row.moneyKind } : undefined} onClose={close} />
      )}
      {dialog?.kind === 'head' && (
        <FormModal title="Change account" subtitle={dialog.head.name} size="sm" url="/api/accounts/heads" method="PUT" extra={{ headId: dialog.head.id }} initial={{ accountId: dialog.head.accountId }} onClose={close}
          intro="This also moves what is already billed under this charge, unless its year is locked."
          fields={[{ key: 'accountId', label: 'Goes to', type: 'select', required: true, options: accounts.filter((a) => a.isActive && ['INCOME', 'FUND', 'LIABILITY'].includes(a.type)).map((a) => ({ value: a.id, label: `${a.name} (${ACCOUNT_TYPE_NAMES[a.type].toLowerCase()})` })) }]} />
      )}
      {dialog?.kind === 'start' && <FormModal title="Books start on" size="sm" url="/api/accounts/books" method="PUT" initial={{ booksStartDate: start }} fields={[{ key: 'booksStartDate', label: 'First day', type: 'date', required: true }]} onClose={close} />}
      {dialog?.kind === 'lock' && <FormModal title="Lock the accounts" size="sm" url="/api/accounts/lock" submitLabel="Lock" done="Accounts locked" initial={{ lockedTo: lockDay }} fields={[{ key: 'lockedTo', label: 'Last day to lock', type: 'date', required: true, hint: 'Usually 31 March of the audited year' }]} onClose={close} />}
      {dialog?.kind === 'pack' && <AuditorsFile years={years} onClose={close} />}
    </>
  )
}

function AuditorsFile({ years, onClose }: { years: Year[]; onClose: () => void }) {
  const toast = useToast()
  const [label, setLabel] = useState(years[0].label)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function download() {
    const y = years.find((x) => x.label === label)!
    setBusy(true); setError('')
    try {
      await downloadFromApi(`/api/accounts/audit-pack?from=${y.from}&to=${y.to}`, { method: 'GET' }, `Audit-${label}.xlsx`)
      toast.success('File ready')
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title="Auditor's file" size="sm" onClose={onClose} dismissible={!busy} footer={<><Button onClick={onClose} disabled={busy}>Cancel</Button><Button variant="primary" loading={busy} onClick={download}>Download Excel</Button></>}>
      {error && <Alert variant="danger" className="mb-3">{error}</Alert>}
      <p className="text-sm text-muted mb-3">One Excel file with every statement, the ledgers, vouchers, payments, members&apos; dues, the share registers, resolutions and audit points of the year.</p>
      <SelectField label="Year" value={label} onChange={(e) => setLabel(e.target.value)}>{years.map((y) => <option key={y.label} value={y.label}>{y.label}</option>)}</SelectField>
    </Modal>
  )
}
