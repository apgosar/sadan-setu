import type { SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { formatDateLong } from '@/lib/format'
import { renderHtmlToPdf } from '@/lib/pdf/renderer'
import { e, letterhead, page, type SocietyRow } from '@/lib/pdf/society-page'
import { unitsInOrder } from '@/lib/reports/dues'
import { RESOLUTION_RESULT } from '@/lib/status'
import { ADJOURN, meetingKind, quorumNeeded, quorumRule } from './meeting-rules'
import { membersEntitled } from './meetings'

/** A meeting's papers: the notice with the agenda, the attendance sheet to sign, and the minutes. */
export const MEETING_PAPERS = ['notice', 'attendance', 'minutes'] as const
export type MeetingPaper = (typeof MEETING_PAPERS)[number]
export const isMeetingPaper = (v: string): v is MeetingPaper => (MEETING_PAPERS as readonly string[]).includes(v)

const STYLE = `
  body { font-size: 12.5px; line-height: 1.55; }
  ol { padding-left: 22px; } ol li { margin-bottom: 8px; }
  .pre { white-space: pre-wrap; }
  .item { margin-bottom: 14px; break-inside: avoid; }
  .item h3 { font-size: 12.5px; margin: 0 0 4px; }
  .muted { color: #4b5563; }
  table.lines { font-size: 11px; } table.lines td { height: 26px; } table.lines tr { break-inside: avoid; } table.lines thead { display: table-header-group; }
`
/** "18:30" -> "6:30 pm" */
export function clock(time: string): string {
  const [h, m] = time.split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}

async function load(db: SocietyDb, societyId: string, id: string) {
  const [meeting, society] = await Promise.all([db.meeting.findUnique({ where: { id }, include: { items: { orderBy: { sequence: 'asc' } } } }), db.society.findUniqueOrThrow({ where: { id: societyId } })])
  if (!meeting) throw fail('notFound', 'Meeting not found')
  return { meeting, society, total: await membersEntitled(db, meeting) }
}
type Data = Awaited<ReturnType<typeof load>>
const when = (m: Data['meeting']) => `${formatDateLong(m.meetingDate)} at ${clock(m.startTime)}`
const signed = (s: SocietyRow, who: string) => `<div class="sign"><span></span><span>For <strong>${e(s.name)}</strong><br><br><br>${who}</span></div>`

function noticeHtml({ meeting: m, society, total }: Data) {
  const general = meetingKind(m.kind).quorum !== 'MAJORITY'
  const again = m.kind === 'REDEVELOPMENT'
    ? 'If there is no quorum, no business will be done and a fresh notice will be given.'
    : `If there is no quorum within half an hour, the meeting will be adjourned to a day ${ADJOURN.from} to ${ADJOURN.to} days later, and that meeting will go ahead with the members present.`
  return page(m.title, `${letterhead(society)}<h2>NOTICE: ${e(m.title.toUpperCase())}</h2>
    <p>Date of notice: ${m.noticeDate ? formatDateLong(m.noticeDate) : '__________'}</p>
    <p>Notice is given to all ${general ? 'members of the society' : 'members of the managing committee'} that the ${e(m.title)} will be held on <strong>${when(m)}</strong> at <strong>${e(m.venue)}</strong>, for the following business:</p>
    <ol>${m.items.map((i) => `<li>${e(i.title)}${i.details ? `<div class="pre muted">${e(i.details)}</div>` : ''}</li>`).join('')}</ol>
    ${general ? `<p>${m.adjournedFromId && m.kind !== 'REDEVELOPMENT' ? 'This meeting was adjourned for want of quorum, so it will go ahead with the members present.' : `The quorum is ${quorumNeeded(m.kind, total)} members. ${again}`}</p>` : ''}
    ${signed(society, 'Hon. Secretary')}`, STYLE)
}

async function attendanceHtml(db: SocietyDb, { meeting: m, society }: Data) {
  const people = meetingKind(m.kind).quorum === 'MAJORITY'
    ? (await db.societyMembership.findMany({ where: { isActive: true, toDate: null, role: { in: ['CHAIRMAN', 'SECRETARY', 'TREASURER', 'COMMITTEE'] } }, include: { user: { select: { name: true } } }, orderBy: { createdAt: 'asc' } })).map((x) => ({ unit: '', name: x.user.name }))
    : (await unitsInOrder(db)).filter((u) => u.isActive).map((u) => ({ unit: u.unitNumber, name: u.member }))
  return page(`Attendance: ${m.title}`, `${letterhead(society)}<h2>ATTENDANCE: ${e(m.title.toUpperCase())}</h2><p>${when(m)} at ${e(m.venue)}</p>
    <table class="lines"><thead><tr><th>No.</th><th>Unit</th><th>Member</th><th style="width:34%">Signature</th></tr></thead><tbody>${people.map((p, i) => `<tr><td>${i + 1}</td><td>${e(p.unit)}</td><td>${e(p.name)}</td><td></td></tr>`).join('')}</tbody></table>`, STYLE)
}

function minutesHtml({ meeting: m, society, total }: Data) {
  return page(`Minutes: ${m.title}`, `${letterhead(society)}<h2>MINUTES: ${e(m.title.toUpperCase())}</h2>
    ${m.status === 'HELD' ? '' : '<div class="stamp">DRAFT</div>'}
    <p>Held on <strong>${when(m)}</strong> at <strong>${e(m.venue)}</strong>. ${m.chairedBy ? `${e(m.chairedBy)} took the chair. ` : ''}${m.membersPresent !== null ? `${m.membersPresent} of ${total} members were present (the quorum is ${quorumNeeded(m.kind, total)}: ${quorumRule(m.kind)}).` : ''}</p>
    ${m.items.map((i, n) => `<div class="item"><h3>${n + 1}. ${e(i.title)}</h3>${i.resolution ? `<div class="pre">${e(i.resolution)}</div>` : ''}<div class="muted">${[
      i.proposedBy ? `Proposed by: ${e(i.proposedBy)}` : '', i.secondedBy ? `Seconded by: ${e(i.secondedBy)}` : '', i.votesFor !== null || i.votesAgainst !== null ? `Votes: ${i.votesFor ?? 0} for, ${i.votesAgainst ?? 0} against` : '', i.result ? `<strong>${RESOLUTION_RESULT[i.result]?.label}</strong>` : '',
    ].filter(Boolean).join(' · ')}</div></div>`).join('')}
    ${m.minutes ? `<div class="pre">${e(m.minutes)}</div>` : ''}
    <p>The meeting ended with a vote of thanks to the chair.</p>
    <div class="sign"><span>Hon. Secretary</span><span>Chairman of the meeting<br><br>Date of confirmation: __________</span></div>`, STYLE)
}

export async function meetingPdf(db: SocietyDb, societyId: string, id: string, paper: MeetingPaper): Promise<Buffer> {
  const data = await load(db, societyId, id)
  const html = paper === 'notice' ? noticeHtml(data) : paper === 'minutes' ? minutesHtml(data) : await attendanceHtml(db, data)
  return renderHtmlToPdf(html, { margin: '16mm' })
}
