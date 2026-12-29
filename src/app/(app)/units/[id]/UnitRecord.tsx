'use client'

import { ArrowLeft, ArrowRightLeft, Ban, Mail, Pencil, Trash2, Undo2 } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { Alert, Badge, Button, ButtonLink, Card, CardHeader, PageHeader, StatusBadge, Tabs, useConfirm, useToast } from '@/components/ui'
import RecordSection, { attachTarget } from '@/components/records/RecordSection'
import TransferModal from '@/components/records/TransferModal'
import DocumentsPanel, { type DocumentRow } from '@/components/records/DocumentsPanel'
import UnitForm, { type UnitFormValues } from '@/components/records/UnitForm'
import UnitLedger, { type LedgerView } from '@/components/billing/UnitLedger'
import type { SlotOption } from '@/components/records/RecordForm'
import { tint } from '@/components/building/building-model'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { formatDate, formatRupees } from '@/lib/format'
import { formatPhone } from '@/lib/phone'
import { COLOR_MODES, colorStatusLabel, occupancyLabel, rentStatus, transferReasonLabel } from '@/lib/status'
import type { UnitHealth } from '@/lib/unit-health'

type Rec = Record<string, unknown> & { id: string }
interface Transfer { id: string; fromNames: string[]; toNames: string[]; reason: string; transferDate: string | Date; resolutionDate: string | Date | null }
type Certificate = Rec & { certificateNo: string; holderNames: string[]; status: string; transfers: Transfer[] }

interface Props {
  unit: UnitFormValues & {
    id: string
    isActive: boolean
    building: { id: string; name: string }
    owners: Rec[]
    certificates: Certificate[]
    nominations: Rec[]
    chainAgreements: Rec[]
    rentAgreements: (Rec & { endDate: string | Date; endedOn: string | Date | null })[]
    allotments: Rec[]
    vehicles: Rec[]
    documents: DocumentRow[]
  }
  health: UnitHealth
  ledger: LedgerView
  canBill: boolean
  buildings: { id: string; name: string }[]
  slots: SlotOption[]
  canEdit: boolean
  canTransfer: boolean
  canManage: boolean
  /** It has bills, payments or a share certificate, so it is taken out of use rather than deleted */
  hasKeptRecords: boolean
}

const TABS = ['overview', 'ownership', 'tenancy', 'parking', 'documents', 'ledger'] as const
type Tab = (typeof TABS)[number]

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="kv-row"><span className="kv-label">{label}</span><span className="kv-value">{children}</span></div>
)

/** Everything the society knows about one unit, in tabs. Each list is a RecordSection built from lib/record-kinds.ts. */
export default function UnitRecord({ unit, health, ledger, canBill, buildings, slots, canEdit, canTransfer, canManage, hasKeptRecords }: Props) {
  const router = useRouter()
  const search = useSearchParams()
  const toast = useToast()
  const confirm = useConfirm()
  const initial = search.get('tab') as Tab | null
  const [tab, setTab] = useState<Tab>(initial && TABS.includes(initial) ? initial : 'overview')
  const [editing, setEditing] = useState(false)
  const [transferring, setTransferring] = useState<Certificate | null>(null)

  const chooseTab = (t: Tab) => { setTab(t); router.replace(`/units/${unit.id}?tab=${t}`, { scroll: false }) }
  const owners = unit.owners.filter((o) => !o.toDate)
  const certificate = unit.certificates.find((c) => c.status === 'CURRENT')
  const rent = unit.rentAgreements.find((a) => !a.endedOn)

  async function deleteUnit() {
    if (!(await confirm({ title: `Delete unit ${unit.unitNumber}?`, message: 'The unit and every record and document under it are deleted. This cannot be undone.', confirmLabel: 'Delete unit', danger: true }))) return
    try {
      await fetchJson(`/api/units/${unit.id}`, { method: 'DELETE' })
      toast.success('Unit deleted')
      router.push('/units')
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function setInUse(isActive: boolean) {
    if (!isActive && !(await confirm({ title: `Mark ${unit.unitNumber} as not in use?`, message: 'It gets no new bills and leaves the building view and the counts. Its records, bills and payments stay, and you can bring it back.', confirmLabel: 'Mark not in use' }))) return
    try {
      await fetchJson(`/api/units/${unit.id}`, jsonRequest('PATCH', { isActive }))
      toast.success(isActive ? `${unit.unitNumber} is back in use` : `${unit.unitNumber} is marked as not in use`)
      router.refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  // Every record a document can be attached to, for the Documents tab
  const targets = [
    ...unit.owners.map((r) => attachTarget('owner', r, slots)),
    ...unit.certificates.map((r) => attachTarget('certificate', r, slots)),
    ...unit.nominations.map((r) => attachTarget('nomination', r, slots)),
    ...unit.chainAgreements.map((r) => attachTarget('chain', r, slots)),
    ...unit.rentAgreements.map((r) => attachTarget('rent', r, slots)),
    ...unit.allotments.map((r) => attachTarget('allotment', r, slots)),
    ...unit.vehicles.map((r) => attachTarget('vehicle', r, slots)),
  ]

  const count = (n: number) => (n > 0 ? <span className="tab-count">{n}</span> : null)

  return (
    <>
      <PageHeader
        eyebrow={<>{COLOR_MODES.map((m) => <span key={m.value} className="bv-status-pill bv-status-pill-sm" style={tint(health[m.value])}>{colorStatusLabel(health[m.value])}</span>)}</>}
        actions={
          <>
            <ButtonLink href="/buildings"><ArrowLeft /> Building View</ButtonLink>
            {canEdit && <ButtonLink href={`/letters?unit=${unit.id}`}><Mail /> Write letter</ButtonLink>}
            {canEdit && <Button variant="primary" onClick={() => setEditing(true)}><Pencil /> Edit unit</Button>}
          </>
        }
      />

      {!unit.isActive && (
        <Alert variant="info" className="mb-4">
          <div className="flex gap-3 items-center justify-between wrap">
            <span>This unit is not in use: it gets no new bills. Its records and account are kept.</span>
            {canManage && <Button size="sm" onClick={() => setInUse(true)}><Undo2 /> Bring back into use</Button>}
          </div>
        </Alert>
      )}

      <div className="mb-4">
        <Tabs<Tab> active={tab} onChange={chooseTab} label="Unit sections" items={[
          { id: 'overview', label: 'Overview', badge: count(health.warnings.length) },
          { id: 'ownership', label: 'Ownership & share certificate' },
          { id: 'tenancy', label: 'Tenant & rent agreement' },
          { id: 'parking', label: 'Parking & vehicles' },
          { id: 'documents', label: 'Documents', badge: count(unit.documents.length) },
          { id: 'ledger', label: 'Account' },
        ]} />
      </div>

      {tab === 'overview' && (
        <div className="grid grid-2 gap-4">
          <Card className="p-5">
            <CardHeader title="Unit" />
            <div className="kv-list">
              <Row label="Building">{unit.building.name}</Row>
              <Row label="Carpet area">{unit.carpetAreaSqft ? `${unit.carpetAreaSqft} sq ft` : '—'}</Row>
              <Row label="Built-up area">{unit.builtupAreaSqft ? `${unit.builtupAreaSqft} sq ft` : '—'}</Row>
              {unit.agreementAreaSqft ? <Row label="Area as per agreement">{unit.agreementAreaSqft} sq ft</Row> : null}
              <Row label="Who lives here">{occupancyLabel(unit.occupancy)}{unit.occupiedSince ? ` since ${formatDate(unit.occupiedSince)}` : ''}</Row>
              <Row label="Bills to">{unit.billingName || String(owners[0]?.name ?? '—')}{unit.billingMobile ? ` · ${formatPhone(unit.billingMobile)}` : ''}</Row>
              <Row label="Dues">{ledger.balancePaise > 0 ? <span className="amount-due">{formatRupees(ledger.balancePaise / 100)}</span> : ledger.balancePaise < 0 ? `${formatRupees(-ledger.balancePaise / 100)} paid in advance` : 'Nil'}</Row>
            </div>
            {unit.notes && <p className="text-sm text-secondary mt-3">{unit.notes}</p>}
          </Card>

          <Card className="p-5">
            <CardHeader title="At a glance" />
            <div className="kv-list">
              <Row label="Share certificate">{certificate ? <>No. {certificate.certificateNo}</> : <span className="text-danger">Not recorded</span>}</Row>
              <Row label="In the name of">{certificate ? certificate.holderNames.join(', ') : owners.map((o) => String(o.name)).join(', ') || '—'}</Row>
              <Row label="Names last updated">{certificate?.lastUpdatedOn ? formatDate(certificate.lastUpdatedOn as string) : certificate?.issuedOn ? formatDate(certificate.issuedOn as string) : '—'}</Row>
              <Row label="Tenant">{unit.occupancy === 'TENANTED' && rent ? String(rent.tenantNames) : '—'}</Row>
              <Row label="Rent agreement">{unit.occupancy === 'TENANTED' && rent ? <><StatusBadge kind="rent" status={rentStatus(rent)} /> till {formatDate(rent.endDate)}</> : '—'}</Row>
              <Row label="Parking">{unit.allotments.filter((a) => !a.toDate).map((a) => slots.find((s) => s.id === a.slotId)?.code).filter(Boolean).join(', ') || '—'}</Row>
              <Row label="Vehicles">{unit.vehicles.filter((v) => v.isActive).map((v) => String(v.registrationNo)).join(', ') || '—'}</Row>
            </div>
          </Card>

          <Card className="p-5 grid-span-all">
            <CardHeader title="To check" />
            {health.warnings.length === 0 ? (
              <Alert variant="success">The records of this unit are complete</Alert>
            ) : (
              <ul className="warning-list">
                {health.warnings.map((w) => <li key={w.code} className={w.severity === 'missing' ? 'is-missing' : undefined}>{w.message}</li>)}
              </ul>
            )}
          </Card>

          {canManage && unit.isActive && (
            <div className="grid-span-all">
              {hasKeptRecords
                ? <Button size="sm" onClick={() => setInUse(false)}><Ban /> Mark as not in use</Button>
                : <Button variant="danger" size="sm" onClick={deleteUnit}><Trash2 /> Delete unit</Button>}
            </div>
          )}
        </div>
      )}

      {tab === 'ownership' && (
        <>
          <RecordSection kind="owner" unitId={unit.id} records={unit.owners} slots={slots} canEdit={canEdit} documents={unit.documents}
            note="Current owners have no end date. Past owners stay here for the history."
            extra={(r) => (r.toDate ? <Badge variant="muted" className="mt-2">Past owner</Badge> : null)} />
          <RecordSection kind="certificate" unitId={unit.id} records={unit.certificates} slots={slots} canEdit={canEdit} documents={unit.documents}
            note={canTransfer ? 'To change the names on a certificate, use Record transfer so the history is kept.' : 'Names on a certificate are changed by the Chairman or Secretary through a transfer.'}
            extra={(r) => {
              const c = r as Certificate
              return (
                <div className="mt-2">
                  <div className="flex gap-2 items-center wrap">
                    <StatusBadge kind="certificate" status={c.status} />
                    {canTransfer && c.status === 'CURRENT' && <Button size="sm" onClick={() => setTransferring(c)}><ArrowRightLeft /> Record transfer</Button>}
                  </div>
                  {c.transfers.length > 0 && (
                    <div className="transfer-history">
                      <div className="label-caps mt-3 mb-1">Transfer history</div>
                      {c.transfers.map((t) => (
                        <div key={t.id} className="text-sm">
                          <strong>{formatDate(t.transferDate)}</strong> · {transferReasonLabel(t.reason)}: {t.fromNames.join(', ') || '—'} → {t.toNames.join(', ')}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            }} />
          <RecordSection kind="nomination" unitId={unit.id} records={unit.nominations} slots={slots} canEdit={canEdit} documents={unit.documents} />
          <RecordSection kind="chain" unitId={unit.id} records={unit.chainAgreements} slots={slots} canEdit={canEdit} documents={unit.documents}
            note="Every sale of the unit from the builder onwards. Attach each agreement's scan (and its Index II) on its card." />
        </>
      )}

      {tab === 'tenancy' && (
        <RecordSection kind="rent" unitId={unit.id} records={unit.rentAgreements} slots={slots} canEdit={canEdit} documents={unit.documents}
          note="Adding a current rent agreement marks the unit as tenanted."
          extra={(r) => <div className="mt-2"><StatusBadge kind="rent" status={rentStatus(r as { endDate: string; endedOn: string | null })} /></div>} />
      )}

      {tab === 'parking' && (
        <>
          <RecordSection kind="allotment" unitId={unit.id} records={unit.allotments} slots={slots} canEdit={canEdit} documents={unit.documents} />
          <RecordSection kind="vehicle" unitId={unit.id} records={unit.vehicles} slots={slots} canEdit={canEdit} documents={unit.documents} />
        </>
      )}

      {tab === 'ledger' && <UnitLedger unitId={unit.id} ledger={ledger} canBill={canBill} />}

      {tab === 'documents' && <DocumentsPanel unitId={unit.id} documents={unit.documents} targets={targets} canEdit={canEdit} />}

      {editing && <UnitForm unit={unit} buildings={buildings} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); router.refresh() }} />}
      {transferring && <TransferModal certificate={transferring} onClose={() => setTransferring(null)} onSaved={() => { setTransferring(null); router.refresh() }} />}
    </>
  )
}

