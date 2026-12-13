import TopNav from '@/components/layout/TopNav'
import PaymentsList from '@/components/billing/PaymentsList'
import { pageContext } from '@/lib/context'
import { can } from '@/lib/authz'
import { isoDay } from '@/lib/billing/periods'
import { whatsappConfigured } from '@/lib/whatsapp'
import { unitMobile } from '@/lib/billing/billable'

/** The latest payments; older ones are on each unit's account. */
const SHOW = 1000

export default async function PaymentsPage() {
  const { db, role, society } = await pageContext()
  const payments = await db.payment.findMany({
    orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }],
    take: SHOW,
    include: { unit: { select: { id: true, unitNumber: true, billingMobile: true, owners: { where: { toDate: null, mobile: { not: null } }, select: { mobile: true }, take: 1 } } } },
  })
  const rows = payments.map((p) => ({
    id: p.id, receiptNo: p.receiptNo, paidOn: isoDay(p.paidOn), unitId: p.unit.id, unitNumber: p.unit.unitNumber, amountPaise: p.amountPaise,
    mode: p.mode, reference: p.reference, bankName: p.bankName, payerName: p.payerName, chequeDate: p.chequeDate ? isoDay(p.chequeDate) : null,
    status: p.status, statusDate: p.statusDate ? isoDay(p.statusDate) : null, statusReason: p.statusReason, notes: p.notes,
    hasProof: !!p.proofKey, receiptSent: !!p.receiptSentAt, hasMobile: !!unitMobile(p.unit),
  }))
  return (
    <>
      <TopNav title="Payments" subtitle={society.name} />
      <div className="admin-content">
        <PaymentsList rows={rows} canBill={can(role, 'billing')} whatsappLive={whatsappConfigured()} capped={payments.length === SHOW} />
      </div>
    </>
  )
}
