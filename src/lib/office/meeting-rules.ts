import { addDays, daysBetween, utcDay } from '@/lib/billing/periods'
import { formatDate } from '@/lib/format'

/**
 * What the bye-laws and the co-operative rules ask of a meeting: how long a notice, how many members, and what happens
 * without them. Societies' own bye-laws may ask for more, so these warn and never stop anyone. Pure and client-safe.
 */
export const MEETING_KINDS = [
  { value: 'AGM', label: 'Annual general meeting', noticeDays: 14, quorum: 'GENERAL' },
  { value: 'SGM', label: 'Special general meeting', noticeDays: 5, quorum: 'GENERAL' },
  { value: 'REDEVELOPMENT', label: 'General meeting on redevelopment', noticeDays: 14, quorum: 'TWO_THIRDS' },
  { value: 'COMMITTEE', label: 'Managing committee meeting', noticeDays: 3, quorum: 'MAJORITY' },
] as const
export type MeetingKind = (typeof MEETING_KINDS)[number]['value']
export const meetingKind = (v: string) => MEETING_KINDS.find((k) => k.value === v) ?? MEETING_KINDS[1]

/** An adjourned general meeting is held this many days later, and then goes ahead with whoever comes */
export const ADJOURN = { from: 7, to: 30 } as const

export interface MeetingFacts {
  kind: string
  meetingDate: Date
  noticeDate: Date | null
  status: string
  membersTotal: number
  membersPresent: number | null
  /** It continues a meeting adjourned for want of quorum */
  adjourned: boolean
}

/** Members needed: two-thirds or 20, whichever is less; two-thirds for redevelopment; more than half of a committee */
export function quorumNeeded(kind: string, members: number): number {
  const rule = meetingKind(kind).quorum
  if (rule === 'MAJORITY') return Math.floor(members / 2) + 1
  const twoThirds = Math.ceil((members * 2) / 3)
  return rule === 'TWO_THIRDS' ? twoThirds : Math.min(twoThirds, 20)
}

export const quorumRule = (kind: string) => ({ GENERAL: 'two-thirds of the members or 20, whichever is less', TWO_THIRDS: 'two-thirds of the members', MAJORITY: 'more than half of the committee' })[meetingKind(kind).quorum]

/** The last day the notice can go out: the days between must be clear, not counting the notice day or the meeting day */
export const noticeBy = (kind: string, meetingDate: Date) => addDays(meetingDate, -(meetingKind(kind).noticeDays + 1))

/** Whether a meeting short of members may go on: only an ordinary general meeting that was adjourned */
export const quorumWaived = (m: Pick<MeetingFacts, 'kind' | 'adjourned'>) => m.adjourned && meetingKind(m.kind).quorum === 'GENERAL'

export function meetingWarnings(m: MeetingFacts, today = new Date()): string[] {
  const out: string[] = []
  if (m.status === 'CANCELLED' || m.status === 'ADJOURNED') return out
  const rule = meetingKind(m.kind)
  const noticeRuns = !quorumWaived(m) // the first notice already told of the adjourned day
  const clear = m.noticeDate ? daysBetween(m.noticeDate, m.meetingDate) - 1 : null
  const last = noticeBy(m.kind, m.meetingDate)
  if (noticeRuns && clear !== null && clear < rule.noticeDays) out.push(`The notice gives ${Math.max(clear, 0)} clear days; ${rule.noticeDays} are needed`)
  else if (noticeRuns && clear === null && m.status === 'PLANNED') out.push(last < utcDay(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()) ? `It is too late to give ${rule.noticeDays} clear days' notice for this date` : `Send the notice by ${formatDate(last)} to give ${rule.noticeDays} clear days`)
  const needed = quorumNeeded(m.kind, m.membersTotal)
  if (m.membersPresent !== null && m.membersPresent < needed && !quorumWaived(m)) {
    out.push(`${m.membersPresent} present; the quorum is ${needed} (${quorumRule(m.kind)})`)
  }
  if (m.kind === 'AGM' && m.meetingDate > utcDay(m.meetingDate.getUTCMonth() >= 3 ? m.meetingDate.getUTCFullYear() : m.meetingDate.getUTCFullYear() - 1, 8, 30)) out.push('The annual general meeting should be held by 30 September')
  return out
}

/** The usual agenda, to start from */
export const STANDARD_AGENDA: Record<MeetingKind, readonly string[]> = {
  AGM: [
    'To read and confirm the minutes of the last general meeting', 'To receive the committee\'s report on the working of the society for the year', 'To consider the audited statement of accounts, the balance sheet and the audit report with the rectification report',
    'To appoint the statutory auditor for the coming year', 'To consider the budget and the maintenance charges for the coming year', 'To review the dues of members and the action for recovery', 'Any other matter with the permission of the chair',
  ],
  SGM: ['To read and confirm the minutes of the last general meeting'],
  REDEVELOPMENT: ['To read and confirm the minutes of the last general meeting', 'To consider the redevelopment of the society\'s building'],
  COMMITTEE: ['To read and confirm the minutes of the last committee meeting', 'To review collections, dues and payments made', 'To consider applications for membership, transfer and nomination', 'To consider letters and complaints received', 'Any other matter with the permission of the chair'],
}
