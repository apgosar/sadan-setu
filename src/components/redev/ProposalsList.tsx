'use client'

import Link from 'next/link'
import { FileText, GitCompareArrows, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Button, ButtonLink, Card, CardHeader, CheckboxField, EmptyState, PageHeader, StatusBadge, TextField, cn, useToast } from '@/components/ui'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { formatDate, formatNumber, formatPaise } from '@/lib/format'
import { describeExtraArea } from '@/lib/redev/compare'
import type { ProposalView } from '@/lib/redev/proposals'

type Row = ProposalView & { documents: number }
const MAX = 5

/** The offers received, the ones to compare, and the market rate the extra area is valued at. */
export default function ProposalsList({ proposals, canEdit, marketRatePaise }: { proposals: Row[]; canEdit: boolean; marketRatePaise: number | null }) {
  const router = useRouter()
  const [picked, setPicked] = useState<string[]>(() => proposals.filter((p) => p.status !== 'REJECTED').slice(0, MAX).map((p) => p.id))
  const toggle = (id: string) => setPicked((o) => (o.includes(id) ? o.filter((x) => x !== id) : o.length >= MAX ? o : [...o, id]))
  const ready = picked.length >= 2

  return (
    <>
      <PageHeader
        subtitle="Developers' offers, side by side for every unit"
        actions={
          <>
            {canEdit && <ButtonLink href="/redevelopment/new"><Plus /> Add proposal</ButtonLink>}
            <Button variant="primary" disabled={!ready} onClick={() => router.push(`/redevelopment/compare?ids=${picked.join(',')}`)}>
              <GitCompareArrows /> Compare {picked.length || ''}
            </Button>
          </>
        }
      />
      {proposals.length === 1 && <Alert variant="info" className="mb-4">Add a second proposal to compare them.</Alert>}
      {proposals.length > 1 && !ready && <Alert variant="info" className="mb-4">Tick two to five proposals to compare.</Alert>}

      {proposals.length === 0 ? (
        <Card className="p-5 mb-4">
          <EmptyState title="No proposals yet">{canEdit ? 'Add each developer\'s offer: the extra area, rent, corpus and other terms. Then compare them unit by unit.' : 'Proposals added by the committee appear here.'}</EmptyState>
        </Card>
      ) : (
        <div className="proposal-grid mb-4">
          {proposals.map((p) => (
            <Card key={p.id} className={cn('proposal-card', picked.includes(p.id) && 'is-picked')}>
              <div className="flex justify-between items-start gap-2">
                <div className="min-w-0">
                  <Link href={`/redevelopment/${p.id}`} className="proposal-name">{p.developerName}</Link>
                  <div className="text-xs text-muted">Received {formatDate(p.receivedOn)}{p.validUntil ? ` · valid until ${formatDate(p.validUntil)}` : ''}</div>
                </div>
                <StatusBadge kind="proposal" status={p.status} />
              </div>
              <dl className="proposal-terms">
                <dt>Extra area</dt><dd>{describeExtraArea(p)}</dd>
                <dt>Rent</dt><dd>{formatPaise(p.rentPerSqftPaise)} a sq ft × {p.rentMonths} months{p.rentEscalationPercent ? `, +${formatNumber(p.rentEscalationPercent)}% a year` : ''}</dd>
                <dt>Corpus</dt><dd>{formatPaise(p.corpusPerSqftPaise)} a sq ft</dd>
                <dt>New homes in</dt><dd>{p.constructionMonths ? `${p.constructionMonths} months` : '—'}</dd>
              </dl>
              <div className="flex justify-between items-center gap-2">
                <CheckboxField label="Compare" checked={picked.includes(p.id)} disabled={!picked.includes(p.id) && picked.length >= MAX} onChange={() => toggle(p.id)} />
                {p.documents > 0 && <span className="text-xs text-muted flex items-center gap-1"><FileText aria-hidden="true" /> {p.documents} paper{p.documents === 1 ? '' : 's'}</span>}
              </div>
            </Card>
          ))}
        </div>
      )}

      <MarketRate marketRatePaise={marketRatePaise} canEdit={canEdit} />
    </>
  )
}

function MarketRate({ marketRatePaise, canEdit }: { marketRatePaise: number | null; canEdit: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const [value, setValue] = useState(marketRatePaise == null ? '' : String(marketRatePaise / 100))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true); setError('')
    try {
      await fetchJson('/api/redev-settings', jsonRequest('PUT', { marketRate: value }))
      toast.success(value ? 'Market rate saved' : 'Market rate cleared')
      router.refresh()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="p-5">
      <CardHeader title="Value of the extra area" />
      <p className="text-sm text-muted mb-3">
        The comparison adds the extra area to each unit&apos;s benefit at this rate: what a sq ft of a new flat here would sell for. Leave it blank to compare the area in sq ft only.
      </p>
      {canEdit ? (
        <form onSubmit={submit} className="flex gap-2 wrap items-end">
          <TextField label="Market rate a sq ft (₹)" type="number" step="any" min={0} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} error={error || undefined} wrapperClassName="market-rate-field" />
          <Button type="submit" loading={saving}>Save</Button>
        </form>
      ) : (
        <p className="font-semibold">{marketRatePaise ? `${formatPaise(marketRatePaise)} a sq ft` : 'Not set'}</p>
      )}
    </Card>
  )
}
