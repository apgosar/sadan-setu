import { notFound } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import VoucherActions from '@/components/accounts/VoucherActions'
import AttachedDocuments from '@/components/records/AttachedDocuments'
import { Alert, Card, PageHeader, StatusBadge, Table, Td } from '@/components/ui'
import { can } from '@/lib/authz'
import { pageContext } from '@/lib/context'
import { attachedDocuments } from '@/lib/documents'
import { formatDate, formatPaise } from '@/lib/format'
import { plain } from '@/lib/plain'
import { voucherKindLabel } from '@/lib/status'

export default async function VoucherPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { db, role, society } = await pageContext()
  const [v, documents] = await Promise.all([
    db.voucher.findUnique({ where: { id }, include: { lines: { orderBy: { sequence: 'asc' }, include: { account: { select: { name: true } } } }, bankEntry: { select: { entryDate: true, narration: true } } } }), attachedDocuments(db, 'voucher', id),
  ])
  if (!v) notFound()
  const canEdit = can(role, 'accounts')
  const locked = !!society.booksLockedTo && v.voucherDate <= society.booksLockedTo
  const lines = v.lines.map((l) => ({ id: l.id, name: l.account.name, paise: Number(l.amountPaise) }))
  const facts: [string, string | null][] = [['Date', formatDate(v.voucherDate)], [v.kind === 'RECEIPT' ? 'Received from' : 'Paid to', v.party], ['For', v.narration], ['Cheque or reference', v.reference], ['On the bank statement', v.bankEntry ? formatDate(v.bankEntry.entryDate) : null]]
  return (
    <>
      <TopNav title={v.number} subtitle={voucherKindLabel(v.kind)} />
      <div className="admin-content">
        <PageHeader subtitle={<StatusBadge kind="voucher" status={v.status} />} actions={<VoucherActions id={id} number={v.number} canCancel={canEdit && v.status === 'POSTED' && !locked} />} />
        {v.cancelReason && <Alert variant="warning" className="mb-4">Cancelled: {v.cancelReason}</Alert>}
        <Card className="p-5 mb-4"><div className="kv-list">{facts.filter(([, x]) => x).map(([k, x]) => <div key={k} className="kv-row"><span className="kv-label">{k}</span><span className="kv-value">{x}</span></div>)}</div></Card>
        <Card flush className="mb-4">
          <Table stack>
            <thead><tr><th>Account</th><th className="text-right">Debit</th><th className="text-right">Credit</th></tr></thead>
            <tbody>{lines.map((l) => (
              <tr key={l.id}>
                <Td lead>{l.name}</Td>
                <Td label="Debit" className={`text-right amount${l.paise > 0 ? '' : ' report-blank'}`}>{l.paise > 0 && formatPaise(l.paise)}</Td>
                <Td label="Credit" className={`text-right amount${l.paise < 0 ? '' : ' report-blank'}`}>{l.paise < 0 && formatPaise(-l.paise)}</Td>
              </tr>
            ))}</tbody>
          </Table>
        </Card>
        <AttachedDocuments on="voucher" id={id} title="Bill and papers" kinds={['EXPENSE_BILL', 'OTHER']} empty="Upload the bill or invoice this voucher pays" documents={plain(documents)} canEdit={canEdit} />
      </div>
    </>
  )
}
