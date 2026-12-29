import { Card, CardHeader } from '@/components/ui'
import { formatDateTimeLong } from '@/lib/format'
import { tr, trAny, type Lang } from '@/lib/i18n'
import { COMPLAINT_STATUS } from '@/lib/status'

interface Update { id: string; by: string; fromOffice: boolean; text: string | null; status: string | null; createdAt: Date }

/** What was said and done on a complaint, oldest first; the same for the member and the office. */
export default function ComplaintThread({ updates, lang = 'en' }: { updates: Update[]; lang?: Lang }) {
  return (
    <Card className="p-5 mb-4">
      <CardHeader title={tr(lang, 'Messages')} />
      {updates.length === 0 && <p className="text-muted">{tr(lang, 'No reply yet')}</p>}
      {updates.map((u) => (
        <div key={u.id} className={u.fromOffice ? 'quote mb-3' : 'mb-3'}>
          <p className="text-xs text-muted">{u.by}{u.fromOffice && `, ${tr(lang, 'Office')}`} · {formatDateTimeLong(u.createdAt)}</p>
          {u.text && <p className="pre-wrap">{u.text}</p>}
          {u.status && <p className="text-sm text-muted">{tr(lang, 'Status changed to')}: {trAny(lang, COMPLAINT_STATUS[u.status]?.label ?? u.status)}</p>}
        </div>
      ))}
    </Card>
  )
}
