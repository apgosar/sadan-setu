'use client'

import { FileText, QrCode } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import UpiQr from '@/components/billing/UpiQr'
import { Button, Card, CardHeader, StatusBadge, cn } from '@/components/ui'
import { formatDate, formatPaise } from '@/lib/format'
import { tr, type Lang, type Phrase } from '@/lib/i18n'
import type { MyUnit } from '@/lib/member/portal'

/** One unit of the signed-in member: what is due, how to pay, bills, payments, and the details on record. */
export default function MyUnitCard({ unit, lang, bank }: { unit: MyUnit; lang: Lang; bank: string }) {
  const [qr, setQr] = useState(false)
  const t = (text: Phrase) => tr(lang, text)
  const record: [Phrase, string][] = [
    ['Members', unit.owners.join(', ')],
    ['Share certificate', unit.certificates.map((c) => (c.shares ? `${c.number} (${c.shares} ${t('Shares')})` : c.number)).join(', ')],
    ['Nominee', unit.nominees.join(', ')],
    ['Parking', unit.parking.join(', ')],
  ]
  return (
    <section className="mb-6" aria-label={unit.unitNumber}>
      <Card className="p-5 mb-4">
        <h2 className="card-title">{t('Unit')} {unit.unitNumber} <span className="text-sm text-muted">{unit.building}</span></h2>
        <div className="flex justify-between items-center gap-4 wrap mt-3">
          <div>
            <p className="text-sm text-muted">{t(unit.balancePaise < 0 ? 'Paid in advance' : unit.balancePaise > 0 ? 'You owe' : 'Nothing due')}</p>
            <p className={cn('text-2xl font-bold amount', unit.balancePaise > 0 && 'amount-due')}>{formatPaise(Math.abs(unit.balancePaise))}</p>
            {unit.overduePaise > 0 && <p className="text-sm text-muted">{t('Past the due date')}: {formatPaise(unit.overduePaise)}</p>}
          </div>
          {unit.upi && (
            <Button variant="primary" onClick={() => setQr(true)}><QrCode /> {t('Pay by UPI')}</Button>
          )}
        </div>
        {unit.balancePaise > 0 && bank && <p className="text-sm text-muted mt-3">{t('Paying another way? Give your unit number with the payment.')} {t('Bank account')}: {bank}</p>}
      </Card>
      <div className="grid grid-2 gap-4 mb-4">
        <Card className="p-5">
          <CardHeader title={t('Bills')} />
          {unit.bills.length === 0 && <p className="text-muted">{t('No bills yet')}</p>}
          {unit.bills.map((b) => (
            <div key={b.id} className="pay-row">
              <div className="min-w-0"><a href={`/api/bills/${b.id}/pdf`} target="_blank" rel="noreferrer"><FileText aria-hidden="true" /> {b.period}</a><p className="text-xs text-muted">{b.number} · {t('Pay by')} {formatDate(b.dueDate)}</p></div>
              <span className="amount">{formatPaise(b.totalPaise)}</span>
            </div>
          ))}
        </Card>
        <Card className="p-5">
          <CardHeader title={t('Payments')} />
          {unit.payments.length === 0 && <p className="text-muted">{t('No payments yet')}</p>}
          {unit.payments.map((p) => (
            <div key={p.id} className="pay-row">
              <div className="min-w-0">{p.receiptNo && p.status === 'RECORDED' ? <a href={`/api/payments/${p.id}/receipt`} target="_blank" rel="noreferrer"><FileText aria-hidden="true" /> {formatDate(p.paidOn)}</a> : formatDate(p.paidOn)}<p className="text-xs text-muted">{[p.mode, p.receiptNo && `${t('Receipt')} ${p.receiptNo}`].filter(Boolean).join(' · ')}</p></div>
              <div className="text-right"><span className="amount">{formatPaise(p.amountPaise)}</span>{p.status !== 'RECORDED' && <div><StatusBadge kind="payment" status={p.status} lang={lang} /></div>}</div>
            </div>
          ))}
        </Card>
      </div>
      <Card className="p-5">
        <CardHeader title={t('On record with the society')} actions={<Link href={`/my/complaints?new=RECORDS&unit=${unit.id}`}>{t('Something wrong? Tell the society')}</Link>} />
        <dl className="kv-list">{record.map(([k, v]) => <div key={k} className="kv-row"><dt className="kv-label">{t(k)}</dt><dd className="kv-value">{v || t('Not on record')}</dd></div>)}</dl>
      </Card>
      {qr && unit.upi && <UpiQr code={unit.upi} amountPaise={unit.balancePaise} lang={lang} onClose={() => setQr(false)} />}
    </section>
  )
}
