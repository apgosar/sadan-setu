import { ButtonLink, Modal } from '@/components/ui'
import { formatPaise } from '@/lib/format'

export interface UpiCode { link: string; path: string; size: number }

/** The UPI code for a unit's dues, to scan from this screen, with a button that opens a UPI app on this phone. */
export default function UpiQr({ code, amountPaise, onClose }: { code: UpiCode; amountPaise: number; onClose: () => void }) {
  return (
    <Modal title="Pay by UPI" subtitle={`${formatPaise(amountPaise)} due`} size="sm" onClose={onClose} footer={<ButtonLink href={code.link} variant="primary">Open a UPI app</ButtonLink>}>
      <div className="upi-qr">
        <svg viewBox={`0 0 ${code.size} ${code.size}`} shapeRendering="crispEdges" role="img" aria-label="UPI code"><path d={code.path} /></svg>
        <p className="text-sm text-muted">Scan with any UPI app. The payment shows here after it is recorded.</p>
      </div>
    </Modal>
  )
}
