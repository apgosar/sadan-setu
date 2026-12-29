import type { ReactNode } from 'react'
import { cn } from './cn'
import { ACTIVE_STATUS, AUDIT_POINT_STATUS, BANK_STATUS, BILL_STATUS, CERTIFICATE_STATUS, COMPLAINT_STATUS, DEADLINE_STATUS, LETTER_STATUS, MEETING_STATUS, NOTICE_STATUS, OCCUPANCY, PAYMENT_STATUS, PROPOSAL_STATUS, REDEV_CONSENT, REDEV_STEP_STATUS, REDEV_VOTES, RENT_STATUS, RESOLUTION_RESULT, RUN_STATUS, SEND_STATUS, VOUCHER_STATUS, humanize, type StatusStyle } from '@/lib/status'
import { trAny, type Lang } from '@/lib/i18n'

export type BadgeVariant = 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'orange' | 'muted'

export function Badge({ variant = 'muted', children, className, title }: { variant?: BadgeVariant; children: ReactNode; className?: string; title?: string }) {
  return <span className={cn('badge', `badge-${variant}`, className)} title={title}>{children}</span>
}

const REGISTRIES = {
  occupancy: OCCUPANCY,
  rent: RENT_STATUS,
  certificate: CERTIFICATE_STATUS,
  active: ACTIVE_STATUS,
  run: RUN_STATUS,
  bill: BILL_STATUS,
  send: SEND_STATUS,
  payment: PAYMENT_STATUS,
  bank: BANK_STATUS,
  proposal: PROPOSAL_STATUS,
  deadline: DEADLINE_STATUS,
  letter: LETTER_STATUS,
  meeting: MEETING_STATUS,
  redevStep: REDEV_STEP_STATUS,
  redevVote: REDEV_VOTES,
  redevConsent: REDEV_CONSENT,
  notice: NOTICE_STATUS,
  complaint: COMPLAINT_STATUS,
  voucher: VOUCHER_STATUS,
  auditPoint: AUDIT_POINT_STATUS,
  resolution: RESOLUTION_RESULT,
} as const satisfies Record<string, Record<string, StatusStyle>>

/** A status shown the same way on every screen: label and colour come from lib/status.ts, never from the caller. */
export function StatusBadge({ kind, status, className, lang = 'en' }: { kind: keyof typeof REGISTRIES; status: string; className?: string; /** On the members' pages */ lang?: Lang }) {
  const style = (REGISTRIES[kind] as Record<string, StatusStyle>)[status]
  return <span className={cn('badge', style?.badge ?? 'badge-muted', className)}>{trAny(lang, style?.label ?? humanize(status))}</span>
}
