/**
 * Single source of truth for every status shown in the app: labels, badge classes and building-view colours.
 * Client-safe (no server imports). If you add or rename a status, change it here only.
 */

export interface StatusStyle {
  label: string
  badge: string
}

export const humanize = (s: string) => s.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())

// ── Units ─────────────────────────────────────────────────────────────────────

export const UNIT_CATEGORIES = [
  { value: 'FLAT', label: 'Flat' },
  { value: 'SHOP', label: 'Shop' },
  { value: 'OFFICE', label: 'Office' },
  { value: 'GARAGE', label: 'Garage' },
  { value: 'OTHER', label: 'Other' },
] as const
export type UnitCategory = (typeof UNIT_CATEGORIES)[number]['value']
export const UNIT_CATEGORY_VALUES = UNIT_CATEGORIES.map((c) => c.value) as unknown as readonly [UnitCategory, ...UnitCategory[]]
export const categoryLabel = (c: string) => UNIT_CATEGORIES.find((x) => x.value === c)?.label ?? humanize(c)

export const OCCUPANCY: Record<string, StatusStyle> = {
  OWNER_OCCUPIED: { label: 'Owner occupied', badge: 'badge-success' },
  TENANTED: { label: 'Tenanted', badge: 'badge-info' },
  VACANT: { label: 'Vacant / locked', badge: 'badge-muted' },
}
export const OCCUPANCY_VALUES = Object.keys(OCCUPANCY) as [string, ...string[]]
export const occupancyLabel = (s: string) => OCCUPANCY[s]?.label ?? humanize(s)

// ── Rent agreements ───────────────────────────────────────────────────────────

/** A rent agreement counts as expiring this many days before its end date. */
export const RENT_EXPIRING_DAYS = 30

export const RENT_STATUS: Record<string, StatusStyle> = {
  ACTIVE: { label: 'Active', badge: 'badge-success' },
  EXPIRING: { label: 'Expiring soon', badge: 'badge-warning' },
  EXPIRED: { label: 'Expired', badge: 'badge-danger' },
  ENDED: { label: 'Ended', badge: 'badge-muted' },
}

export function rentStatus(a: { endDate: Date | string; endedOn?: Date | string | null }, today = new Date()): keyof typeof RENT_STATUS {
  if (a.endedOn) return 'ENDED'
  const end = new Date(a.endDate)
  const days = (end.getTime() - today.getTime()) / 86_400_000
  if (days < 0) return 'EXPIRED'
  if (days <= RENT_EXPIRING_DAYS) return 'EXPIRING'
  return 'ACTIVE'
}

// ── Share certificates ────────────────────────────────────────────────────────

export const CERTIFICATE_STATUS: Record<string, StatusStyle> = {
  CURRENT: { label: 'Current', badge: 'badge-success' },
  CANCELLED: { label: 'Cancelled', badge: 'badge-muted' },
  DUPLICATE_ISSUED: { label: 'Duplicate issued', badge: 'badge-warning' },
}

export const TRANSFER_REASONS = [
  { value: 'SALE', label: 'Sale' },
  { value: 'TRANSMISSION', label: 'Transmission (death of member)' },
  { value: 'GIFT', label: 'Gift' },
  { value: 'ADDITION', label: 'Name added' },
  { value: 'DELETION', label: 'Name removed' },
  { value: 'CORRECTION', label: 'Correction of name' },
] as const
export const transferReasonLabel = (r: string) => TRANSFER_REASONS.find((x) => x.value === r)?.label ?? humanize(r)

// ── Parking and vehicles ──────────────────────────────────────────────────────

export const PARKING_KINDS = [
  { value: 'CAR', label: 'Car' },
  { value: 'TWO_WHEELER', label: 'Two-wheeler' },
  { value: 'STACK', label: 'Stack (puzzle)' },
] as const
export const parkingKindLabel = (k: string) => PARKING_KINDS.find((x) => x.value === k)?.label ?? humanize(k)

export const VEHICLE_KINDS = [
  { value: 'CAR', label: 'Car' },
  { value: 'TWO_WHEELER', label: 'Two-wheeler' },
  { value: 'OTHER', label: 'Other' },
] as const
export const vehicleKindLabel = (k: string) => VEHICLE_KINDS.find((x) => x.value === k)?.label ?? humanize(k)

// ── Documents ─────────────────────────────────────────────────────────────────

export const DOCUMENT_KINDS = [
  { value: 'SHARE_CERTIFICATE', label: 'Share certificate' },
  { value: 'TRANSFER_PAPERS', label: 'Transfer papers' },
  { value: 'AGREEMENT', label: 'Sale agreement' },
  { value: 'INDEX_II', label: 'Index II' },
  { value: 'RENT_AGREEMENT', label: 'Rent agreement' },
  { value: 'POLICE_VERIFICATION', label: 'Police verification' },
  { value: 'NOC', label: 'NOC' },
  { value: 'NOMINATION', label: 'Nomination form' },
  { value: 'ID_PROOF', label: 'ID proof' },
  { value: 'VEHICLE_RC', label: 'Vehicle RC book' },
  { value: 'PARKING_LETTER', label: 'Parking allotment letter' },
  { value: 'REDEV_OFFER', label: 'Developer\'s offer' },
  { value: 'REDEV_DRAWINGS', label: 'Plans and drawings' },
  { value: 'REDEV_CONSENT', label: 'Written consent' },
  { value: 'REDEV_PAPER', label: 'Redevelopment paper' },
  { value: 'MEETING_NOTICE', label: 'Meeting notice' },
  { value: 'MEETING_MINUTES', label: 'Signed minutes' },
  { value: 'ATTENDANCE', label: 'Attendance sheet' },
  { value: 'LETTER_COPY', label: 'Signed copy of a letter' },
  { value: 'FILING_PROOF', label: 'Proof of filing' },
  { value: 'EXPENSE_BILL', label: 'Bill or invoice' },
  { value: 'AUDIT_REPORT', label: 'Audit report' },
  { value: 'NOTICE_PAPER', label: 'Paper with a notice' },
  { value: 'PHOTO', label: 'Photo' },
  { value: 'OTHER', label: 'Other' },
] as const
export type DocumentKind = (typeof DOCUMENT_KINDS)[number]['value']
export const documentKindLabel = (k: string) => DOCUMENT_KINDS.find((x) => x.value === k)?.label ?? humanize(k)

// ── Bills and payments ────────────────────────────────────────────────────────

export const RUN_STATUS: Record<string, StatusStyle> = {
  DRAFT: { label: 'Draft', badge: 'badge-warning' },
  ISSUED: { label: 'Issued', badge: 'badge-success' },
}

export const BILL_STATUS: Record<string, StatusStyle> = {
  DRAFT: { label: 'Draft', badge: 'badge-warning' },
  ISSUED: { label: 'Issued', badge: 'badge-success' },
  CANCELLED: { label: 'Cancelled', badge: 'badge-muted' },
}

/** Whether a bill or receipt has gone out on WhatsApp */
export const SEND_STATUS: Record<string, StatusStyle> = {
  NOT_SENT: { label: 'Not sent', badge: 'badge-muted' },
  QUEUED: { label: 'Sending', badge: 'badge-info' },
  SENT: { label: 'Sent', badge: 'badge-success' },
  SIMULATED: { label: 'Sent (test mode)', badge: 'badge-info' },
  FAILED: { label: 'Not delivered', badge: 'badge-danger' },
  NO_MOBILE: { label: 'No mobile number', badge: 'badge-warning' },
}

export const PAYMENT_MODES = [
  { value: 'UPI', label: 'UPI' },
  { value: 'NEFT', label: 'NEFT / RTGS' },
  { value: 'IMPS', label: 'IMPS' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'CASH', label: 'Cash' },
  { value: 'OTHER', label: 'Other' },
] as const
export type PaymentMode = (typeof PAYMENT_MODES)[number]['value']
export const PAYMENT_MODE_VALUES = PAYMENT_MODES.map((m) => m.value) as unknown as readonly [PaymentMode, ...PaymentMode[]]
export const paymentModeLabel = (m: string) => PAYMENT_MODES.find((x) => x.value === m)?.label ?? humanize(m)
/** What the reference of a payment is called for its mode */
export const referenceLabel = (mode: string) => (mode === 'CHEQUE' ? 'Cheque no.' : mode === 'CASH' ? 'Reference (optional)' : 'UTR / transaction id')

export const PAYMENT_STATUS: Record<string, StatusStyle> = {
  RECORDED: { label: 'Received', badge: 'badge-success' },
  BOUNCED: { label: 'Cheque bounced', badge: 'badge-danger' },
  REVERSED: { label: 'Reversed', badge: 'badge-muted' },
}

export const BANK_STATUS: Record<string, StatusStyle> = {
  UNMATCHED: { label: 'To match', badge: 'badge-warning' },
  MATCHED: { label: 'Matched', badge: 'badge-success' },
  IGNORED: { label: 'Set aside', badge: 'badge-muted' },
}

// ── The society's office ──────────────────────────────────────────────────────

export const DEADLINE_STATUS: Record<string, StatusStyle> = {
  OVERDUE: { label: 'Overdue', badge: 'badge-danger' },
  SOON: { label: 'Due soon', badge: 'badge-warning' },
  LATER: { label: 'Later', badge: 'badge-info' },
  DONE: { label: 'Done', badge: 'badge-success' },
}

export const LETTER_STATUS: Record<string, StatusStyle> = {
  DRAFT: { label: 'Draft', badge: 'badge-warning' },
  ISSUED: { label: 'Issued', badge: 'badge-success' },
  CANCELLED: { label: 'Cancelled', badge: 'badge-muted' },
}

export const MEETING_STATUS: Record<string, StatusStyle> = {
  PLANNED: { label: 'Planned', badge: 'badge-info' },
  HELD: { label: 'Held', badge: 'badge-success' },
  ADJOURNED: { label: 'Adjourned', badge: 'badge-warning' },
  CANCELLED: { label: 'Cancelled', badge: 'badge-muted' },
}

export const RESOLUTION_RESULT: Record<string, StatusStyle> = {
  PASSED: { label: 'Passed', badge: 'badge-success' },
  REJECTED: { label: 'Not passed', badge: 'badge-danger' },
  DEFERRED: { label: 'Put off', badge: 'badge-warning' },
  NOTED: { label: 'Noted', badge: 'badge-info' },
}

// ── Accounts and audit ───────────────────────────────────────────────────────

export const VOUCHER_KINDS = [
  { value: 'PAYMENT', label: 'Payment', prefix: 'PV' },
  { value: 'RECEIPT', label: 'Other receipt', prefix: 'RV' },
  { value: 'CONTRA', label: 'Bank and cash transfer', prefix: 'CV' },
  { value: 'JOURNAL', label: 'Adjustment (journal)', prefix: 'JV' },
] as const
export type VoucherKind = (typeof VOUCHER_KINDS)[number]['value']
export const voucherKindLabel = (k: string) => VOUCHER_KINDS.find((x) => x.value === k)?.label ?? humanize(k)

export const VOUCHER_STATUS: Record<string, StatusStyle> = {
  POSTED: { label: 'In the books', badge: 'badge-success' },
  CANCELLED: { label: 'Cancelled', badge: 'badge-muted' },
}

export const AUDIT_POINT_STATUS: Record<string, StatusStyle> = {
  OPEN: { label: 'To answer', badge: 'badge-warning' },
  ANSWERED: { label: 'Answered', badge: 'badge-info' },
  CLOSED: { label: 'Closed', badge: 'badge-success' },
}

// ── Notices and complaints ───────────────────────────────────────────────────

export const NOTICE_STATUS: Record<string, StatusStyle> = {
  DRAFT: { label: 'Draft', badge: 'badge-warning' },
  PUBLISHED: { label: 'Published', badge: 'badge-success' },
  WITHDRAWN: { label: 'Withdrawn', badge: 'badge-muted' },
}

export const COMPLAINT_KINDS = [
  { value: 'WATER', label: 'Water' },
  { value: 'LEAKAGE', label: 'Leakage or seepage' },
  { value: 'LIFT', label: 'Lift' },
  { value: 'ELECTRICITY', label: 'Electricity' },
  { value: 'CLEANING', label: 'Cleaning' },
  { value: 'SECURITY', label: 'Security' },
  { value: 'PARKING', label: 'Parking' },
  { value: 'NOISE', label: 'Noise or nuisance' },
  { value: 'BILLING', label: 'Bill or payment' },
  { value: 'RECORDS', label: 'Correction in my details' },
  { value: 'OTHER', label: 'Something else' },
] as const
export const complaintKindLabel = (k: string) => COMPLAINT_KINDS.find((x) => x.value === k)?.label ?? humanize(k)

export const COMPLAINT_STATUS: Record<string, StatusStyle> = {
  OPEN: { label: 'New', badge: 'badge-warning' },
  IN_PROGRESS: { label: 'Being worked on', badge: 'badge-info' },
  DONE: { label: 'Solved', badge: 'badge-success' },
  CLOSED: { label: 'Closed', badge: 'badge-muted' },
}

// ── Redevelopment ─────────────────────────────────────────────────────────────

export const PROPOSAL_STATUS: Record<string, StatusStyle> = {
  RECEIVED: { label: 'Received', badge: 'badge-info' },
  SHORTLISTED: { label: 'Shortlisted', badge: 'badge-warning' },
  SELECTED: { label: 'Selected', badge: 'badge-success' },
  REJECTED: { label: 'Rejected', badge: 'badge-muted' },
}

/** A legal step of redevelopment (lib/redev/steps.ts) */
export const REDEV_STEP_STATUS: Record<string, StatusStyle> = {
  TODO: { label: 'To do', badge: 'badge-info' },
  OVERDUE: { label: 'Overdue', badge: 'badge-danger' },
  DONE: { label: 'Done', badge: 'badge-success' },
  NOT_NEEDED: { label: 'Not needed', badge: 'badge-muted' },
}
export const REDEV_VOTES: Record<string, StatusStyle> = {
  FOR: { label: 'In favour', badge: 'badge-success' },
  AGAINST: { label: 'Against', badge: 'badge-danger' },
  ABSENT: { label: 'Did not vote', badge: 'badge-muted' },
}
export const REDEV_CONSENT: Record<string, StatusStyle> = {
  PENDING: { label: 'Awaited', badge: 'badge-warning' },
  GIVEN: { label: 'Given', badge: 'badge-success' },
  REFUSED: { label: 'Refused', badge: 'badge-danger' },
}

// ── Building view: what a unit's colour shows ────────────────────────────────

/**
 * The building view colours every unit by one of these. Each mode has its own statuses, so a unit carries one status
 * per mode (see lib/unit-health.ts) and the view picks the one for the chosen mode.
 */
export const COLOR_MODES = [
  { value: 'occupancy', label: 'Occupancy' },
  { value: 'dues', label: 'Dues' },
  { value: 'records', label: 'Records' },
] as const
export type ColorMode = (typeof COLOR_MODES)[number]['value']

type Tone = { fill: string; stroke: string; top: string }
const GREEN: Tone = { fill: '#052e16', stroke: '#16a34a', top: '#22c55e' }
const BLUE: Tone = { fill: '#1f2a44', stroke: '#3f5b94', top: '#5f7fb8' }
const AMBER: Tone = { fill: '#3a2c14', stroke: '#9a6f1d', top: '#d59a35' }
const RED: Tone = { fill: '#3b0d0d', stroke: '#b91c1c', top: '#ef4444' }
const GREY: Tone = { fill: '#202326', stroke: '#51565b', top: '#7b8187' }

export interface UnitColorStatus extends StatusStyle, Tone {
  mode: ColorMode
}

/** Every colour status, in legend order within its mode. */
export const UNIT_COLOR_STATUS: Record<string, UnitColorStatus> = {
  OWNER_OCCUPIED: { mode: 'occupancy', label: 'Owner occupied', badge: 'badge-success', ...GREEN },
  TENANTED: { mode: 'occupancy', label: 'Tenanted', badge: 'badge-info', ...BLUE },
  TENANT_AGREEMENT_EXPIRED: { mode: 'occupancy', label: 'Tenanted, agreement expired', badge: 'badge-danger', ...RED },
  VACANT: { mode: 'occupancy', label: 'Vacant / locked', badge: 'badge-muted', ...GREY },

  DUES_CLEAR: { mode: 'dues', label: 'Paid up', badge: 'badge-success', ...GREEN },
  DUES_PENDING: { mode: 'dues', label: 'Due', badge: 'badge-warning', ...AMBER },
  DUES_OVERDUE: { mode: 'dues', label: 'Overdue over 90 days', badge: 'badge-danger', ...RED },

  RECORDS_OK: { mode: 'records', label: 'Records complete', badge: 'badge-success', ...GREEN },
  RECORDS_ATTENTION: { mode: 'records', label: 'Needs attention', badge: 'badge-warning', ...AMBER },
  RECORDS_MISSING: { mode: 'records', label: 'Key records missing', badge: 'badge-danger', ...RED },
}

export const colorStatusesOf = (mode: ColorMode) => Object.keys(UNIT_COLOR_STATUS).filter((k) => UNIT_COLOR_STATUS[k].mode === mode)
export const colorStatusLabel = (s: string) => UNIT_COLOR_STATUS[s]?.label ?? humanize(s)

// ── Office bearers ────────────────────────────────────────────────────────────

export const ACTIVE_STATUS: Record<string, StatusStyle> = {
  ACTIVE: { label: 'Active', badge: 'badge-success' },
  INACTIVE: { label: 'Inactive', badge: 'badge-muted' },
}
