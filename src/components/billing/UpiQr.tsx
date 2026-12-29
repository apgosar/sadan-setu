import { ButtonLink, Modal } from '@/components/ui'
import { formatPaise } from '@/lib/format'
import { tr, type Lang } from '@/lib/i18n'

export interface UpiCode { link: string; path: string; size: number }

/** The UPI code for a unit's dues, to scan from this screen, with a button that opens a UPI app on this phone. */
export default function UpiQr({ code, amountPaise, lang = 'en', onClose }: { code: UpiCode; amountPaise: number; lang?: Lang; onClose: () => void }) {
  return (
    <Modal title={tr(lang, 'Pay by UPI')} subtitle={`${formatPaise(amountPaise)} ${tr(lang, 'due')}`} size="sm" onClose={onClose} footer={<ButtonLink href={code.link} variant="primary">{tr(lang, 'Open a UPI app')}</ButtonLink>}>
      <div className="upi-qr">
        <svg viewBox={`0 0 ${code.size} ${code.size}`} shapeRendering="crispEdges" role="img" aria-label="UPI code"><path d={code.path} /></svg>
        <p className="text-sm text-muted">{tr(lang, 'Scan with any UPI app. The payment shows here after the society records it.')}</p>
      </div>
    </Modal>
  )
}
