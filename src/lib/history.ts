import { headMethodLabel } from '@/lib/billing/heads'
import { BILLING_CYCLES } from '@/lib/billing/periods'
import { headPurpose } from '@/lib/billing/sharing-rules'
import { formatDate, formatPaise } from '@/lib/format'
import { RECORD_KINDS, type RecordKindName } from '@/lib/record-kinds'
import { redact } from '@/lib/redact'
import { ROLE_LABELS, isRole } from '@/lib/roles'
import { categoryLabel, documentKindLabel, humanize, occupancyLabel, paymentModeLabel, transferReasonLabel } from '@/lib/status'

/**
 * The audit log (lib/audit.ts) in words a committee member can read: what was done, to which unit or person, and each
 * value before and after. Pure and client-safe; the page loads the entries (src/app/(app)/history).
 */

export const HISTORY_GROUPS = [
  { value: 'ALL', label: 'Everything', types: [] },
  { value: 'UNITS', label: 'Units and records', types: ['unit', 'building', 'parkingSlot', 'document', 'import', ...Object.keys(RECORD_KINDS)] },
  { value: 'BILLING', label: 'Billing and payments', types: ['billRun', 'bill', 'payment', 'billHead', 'interestRate', 'reminder', 'bankEntry'] },
  { value: 'ACCOUNTS', label: 'Accounts and audit', types: ['books', 'account', 'voucher', 'auditPoint'] },
  { value: 'MEMBERS', label: 'Notices and complaints', types: ['notice', 'complaint', 'memberLogin'] },
  { value: 'OFFICE', label: 'Meetings, letters and deadlines', types: ['meeting', 'meetingItem', 'letter', 'deadline'] },
  { value: 'SOCIETY', label: 'Society and office bearers', types: ['society', 'officeBearer'] },
  { value: 'REDEVELOPMENT', label: 'Redevelopment', types: ['redevProposal', 'redevComparison', 'redevStep', 'redevConsent'] },
] as const satisfies readonly { value: string; label: string; types: readonly string[] }[]
export type HistoryGroup = (typeof HISTORY_GROUPS)[number]['value']
export const historyGroup = (v: string | null | undefined) => HISTORY_GROUPS.find((g) => g.value === v) ?? HISTORY_GROUPS[0]

const THINGS: Record<string, string> = {
  unit: 'Unit', building: 'Building', parkingSlot: 'Parking slot', document: 'Document', import: 'Excel file', billRun: 'Bills', bill: 'Bill',
  payment: 'Payment', billHead: 'Bill head', interestRate: 'Interest rate', society: 'Society', officeBearer: 'Office bearer',
  reminder: 'Payment reminder', bankEntry: 'Bank entry',
  books: 'Books', account: 'Account', voucher: 'Voucher', auditPoint: 'Audit point',
  notice: 'Notice', complaint: 'Complaint', memberLogin: 'Members\' sign-in',
  meeting: 'Meeting', meetingItem: 'Agenda item', letter: 'Letter', deadline: 'Deadline',
  redevProposal: 'Redevelopment proposal', redevComparison: 'Redevelopment comparison', redevStep: 'Redevelopment step', redevConsent: 'Redevelopment consent',
}
const ACTIONS: Record<string, string> = { created: 'added', updated: 'changed', recalculated: 'worked out again' }

export interface AuditEntry { entityType: string; entityId: string; action: string; oldValues: unknown; newValues: unknown }
export interface Change { label: string; before: string | null; after: string | null }

type Values = Record<string, unknown>
const isValues = (v: unknown): v is Values => typeof v === 'object' && v !== null && !Array.isArray(v)
const kindOf = (type: string) => (type in RECORD_KINDS ? RECORD_KINDS[type as RecordKindName] : null)

/** Ids and bookkeeping that mean nothing to a reader */
const HIDDEN = /^(id|sequence|hasCopy|createdAt|updatedAt|entityType|proposals|reading)$|Id$|Ids$|Key$/
const LABELS: Record<string, string> = {
  memberLoginOn: 'Members can sign in', showUntil: 'Shown until',
  openingPaise: 'Opening balance', booksStartDate: 'Books start on', booksLockedTo: 'Locked up to', voucherDate: 'Date', party: 'Paid to or received from', heading: 'Listed under', moneyKind: 'Bank or cash',
  toName: 'To', repeatMonths: 'Repeats after (months)', remindDays: 'Shown as due soon (days before)', doneOn: 'Done on', doneNote: 'Note', basis: 'Rule', membersTotal: 'Members entitled to attend', membersPresent: 'Members present', votesFor: 'Votes for', votesAgainst: 'Votes against',
  unitNumber: 'Unit number', floorNumber: 'Floor', carpetAreaSqft: 'Carpet area (sq ft)', builtupAreaSqft: 'Built-up area (sq ft)', agreementAreaSqft: 'Area as per agreement (sq ft)',
  occupancy: 'Who lives here', openingBalancePaise: 'Dues brought forward', openingBalance: 'Dues brought forward', billingName: 'Bills in the name of', billingMobile: 'Bills sent to',
  pan: 'PAN', gstin: 'GSTIN', upiId: 'UPI ID', bankIfsc: 'IFSC', ratePaise: 'Rate a month', areaBasis: 'On which area', rates: 'Rates a month', purpose: 'What it is for', method: 'Worked out',
  billDueDays: 'Days to pay', billingCycle: 'Bills are made', interestCapFrom: '12% interest limit starts on', openingBalanceDate: 'Old dues owed from', roundBills: 'Round to whole rupees',
  billNote: 'Note on bills', fromDate: 'From', ratePercent: 'Interest a year (%)', isActive: 'In use', receiptNo: 'Receipt', paidOn: 'Paid on', autoReminders: 'Reminders sent by themselves', reminderAfterDays: 'First reminder (days after the due date)', reminderEveryDays: 'Days between reminders', onlyTenanted: 'Only units given on rent',
}
const NAMED: Record<string, (v: string) => string> = {
  occupancy: occupancyLabel, category: categoryLabel, mode: paymentModeLabel, reason: transferReasonLabel, method: headMethodLabel,
  purpose: (v) => headPurpose(v)?.label ?? humanize(v), role: (v) => (isRole(v) ? ROLE_LABELS[v] : humanize(v)),
  billingCycle: (v) => BILLING_CYCLES.find((c) => c.value === v)?.label ?? humanize(v), status: humanize, areaBasis: humanize,
}

function fieldLabel(type: string, key: string) {
  const own = kindOf(type)?.fields.find((f) => f.key === key)?.label
  if (own) return own
  const words = key.replace(/Paise$/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
  return LABELS[key] ?? words.charAt(0).toUpperCase() + words.slice(1)
}

function shown(type: string, key: string, value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'number') return /Paise$/.test(key) || key === 'openingBalance' ? formatPaise(value) : String(value)
  if (typeof value === 'string') {
    if (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(value)) return formatDate(value)
    if (type === 'document' && key === 'kind') return documentKindLabel(value)
    // "Reason" is a fixed list for a share transfer, and typed in for a bounced cheque
    if (key === 'reason' && type !== 'certificate') return value
    return NAMED[key]?.(value) ?? value
  }
  if (Array.isArray(value)) {
    const items = value.map((v) => (isValues(v) ? [v.name, typeof (v.amountPaise ?? v.amount) === 'number' ? formatPaise(Number(v.amountPaise ?? v.amount)) : ''].filter(Boolean).join(' ') : String(v))).filter(Boolean)
    return items.length ? items.join(', ') : null
  }
  if (!isValues(value)) return String(value)
  const parts = Object.entries(value).map(([k, v]) => `${humanize(k)} ${key === 'rates' && typeof v === 'number' ? formatPaise(v) : String(v)}`)
  return parts.length ? parts.join(', ') : null
}

/** What an entry is about, from its own values: a name or number */
function subject(type: string, before: Values, after: Values): string {
  const title = kindOf(type)?.fields.find((f) => f.title)?.key
  for (const key of [title, 'unitNumber', 'receiptNo', 'label', 'title', 'developerName', 'code', 'name']) {
    if (!key) continue
    const value = after[key] ?? before[key]
    if (typeof value === 'string' && value) return value
  }
  return ''
}

/**
 * One entry in words. `about` is what the page looked up for it (the unit's number, a bill's number), for entries that
 * only hold an id. Values are masked again on the way out, for entries written before a field was masked.
 */
export function describeEntry(entry: AuditEntry, about: string[] = []): { title: string; about: string; changes: Change[] } {
  const type = entry.entityType
  const before = isValues(entry.oldValues) ? (redact(entry.oldValues) as Values) : {}
  const after = isValues(entry.newValues) ? (redact(entry.newValues) as Values) : {}
  const both = Object.keys(before).length > 0 && Object.keys(after).length > 0

  const thing = THINGS[type] ?? (kindOf(type) ? humanize(kindOf(type)!.singular).replace(/ (\w)/g, (m) => m.toLowerCase()) : humanize(type))
  const name = subject(type, before, after)
  const changes: Change[] = []
  // A change lists what was sent and differs; an added or deleted record lists everything it held
  for (const key of Object.keys(both ? after : { ...before, ...after })) {
    if (HIDDEN.test(key)) continue
    const change = { label: fieldLabel(type, key), before: shown(type, key, before[key]), after: shown(type, key, after[key]) }
    // The name is already in `about`, so it is listed only when it changed
    if (change.before !== change.after && (both || (change.after ?? change.before) !== name)) changes.push(change)
  }
  const names = [...about, name].filter(Boolean)
  return { title: `${thing} ${ACTIONS[entry.action] ?? entry.action}`, about: [...new Set(names)].join(' · '), changes }
}
