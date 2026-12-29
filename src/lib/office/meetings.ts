import { z } from 'zod'
import { audit } from '@/lib/audit'
import { dayOf, daysBetween } from '@/lib/billing/periods'
import { transaction, type SocietyDb } from '@/lib/db'
import { refuseIfPapers } from '@/lib/documents'
import { fail } from '@/lib/errors'
import { needed, neededDay, oneOf, optDay, optInt, optText, type Actor } from '@/lib/fields'
import { RESOLUTION_RESULT } from '@/lib/status'
import { ADJOURN, MEETING_KINDS, meetingKind, quorumNeeded, quorumWaived, STANDARD_AGENDA } from './meeting-rules'

/** General body and committee meetings: the plan, the agenda, what was decided, and adjourning for want of quorum. */

const time = z.string({ message: 'Enter the time' }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter the time')
const kind = oneOf(MEETING_KINDS.map((k) => k.value), 'Choose the kind of meeting')

export const MeetingSchema = z.object({
  kind, title: optText(160), meetingDate: neededDay('Enter the date of the meeting'), startTime: time, venue: needed('Enter where it is held', 200), noticeDate: optDay('Enter a valid notice date'),
  membersTotal: optInt('Enter how many members there are'),
}).refine((m) => !m.noticeDate || m.noticeDate <= m.meetingDate, { message: 'The notice cannot be after the meeting', path: ['noticeDate'] })
export const NewMeetingSchema = MeetingSchema.and(z.object({ standardAgenda: z.boolean().default(false) }))

export const MeetingItemSchema = z.object({
  title: needed('Enter the matter', 400), details: optText(2000), resolution: optText(4000), proposedBy: optText(120), secondedBy: optText(120),
  votesFor: optInt('Enter the votes for'), votesAgainst: optInt('Enter the votes against'), result: z.preprocess((v) => v || null, oneOf(Object.keys(RESOLUTION_RESULT), 'Choose the result').nullable()),
})
export const MeetingActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('held'), membersPresent: optInt('Enter how many were present').refine((v) => v !== null && v > 0, 'Enter how many were present'), chairedBy: needed('Enter who chaired the meeting', 120), minutes: optText(10_000) }),
  z.object({ action: z.literal('adjourn'), meetingDate: neededDay('Enter the new date'), startTime: time, venue: needed('Enter where it is held', 200), membersPresent: optInt('Enter how many were present') }),
  z.object({ action: z.literal('cancel') }),
  z.object({ action: z.literal('reopen') }),
])
export const ItemOrderSchema = z.object({ ids: z.array(z.string()).min(1).max(200) })

const log = (actor: Actor, entityId: string, action: string, newValues: unknown, oldValues?: unknown) => audit({ ...actor, entityType: 'meeting', entityId, action, newValues, oldValues })

/** Who may attend: a member for every unit in use, or the committee */
export async function membersEntitled(db: SocietyDb, meeting: { kind: string; membersTotal?: number | null }): Promise<number> {
  if (meeting.membersTotal) return meeting.membersTotal
  return meetingKind(meeting.kind).quorum === 'MAJORITY'
    ? db.societyMembership.count({ where: { isActive: true, toDate: null, role: { in: ['CHAIRMAN', 'SECRETARY', 'TREASURER', 'COMMITTEE'] } } })
    : db.unit.count({ where: { isActive: true } })
}

async function find(db: SocietyDb, id: string) {
  const m = await db.meeting.findUnique({ where: { id } })
  if (!m) throw fail('notFound', 'Meeting not found')
  return m
}
const named = (m: { title: string | null; kind: string }) => m.title || meetingKind(m.kind).label

export async function createMeeting(db: SocietyDb, actor: Actor, { standardAgenda, ...input }: z.infer<typeof NewMeetingSchema>) {
  const data = { ...input, title: named(input) }
  const meeting = await transaction(db, async (tx) => {
    const m = await tx.meeting.create({ data: { ...data, societyId: actor.societyId, createdById: actor.userId } })
    const agenda = standardAgenda ? STANDARD_AGENDA[meetingKind(input.kind).value] : []
    if (agenda.length) await tx.meetingItem.createMany({ data: agenda.map((title, i) => ({ societyId: actor.societyId, meetingId: m.id, sequence: i + 1, title })) })
    return m
  })
  await log(actor, meeting.id, 'created', data)
  return meeting
}

export async function updateMeeting(db: SocietyDb, actor: Actor, id: string, input: z.infer<typeof MeetingSchema>) {
  const old = await find(db, id)
  if (old.status !== 'PLANNED') throw fail('conflict', 'Only a planned meeting can be changed')
  const data = { ...input, title: named(input) }
  await db.meeting.update({ where: { id }, data })
  await log(actor, id, 'updated', data, { kind: old.kind, title: old.title, meetingDate: old.meetingDate, startTime: old.startTime, venue: old.venue, noticeDate: old.noticeDate, membersTotal: old.membersTotal })
}

export async function deleteMeeting(db: SocietyDb, actor: Actor, id: string) {
  const old = await find(db, id)
  if (old.status !== 'PLANNED' || old.noticeDate) throw fail('conflict', 'Notice of this meeting has gone out, so it stays in the record. Cancel it instead')
  await refuseIfPapers(db, 'meeting', id)
  await db.meeting.delete({ where: { id } })
  await log(actor, id, 'deleted', undefined, { title: old.title, meetingDate: old.meetingDate })
}

export async function actOnMeeting(db: SocietyDb, actor: Actor, id: string, input: z.infer<typeof MeetingActionSchema>) {
  const m = await find(db, id)
  if (input.action === 'reopen') {
    if (m.status !== 'HELD' && m.status !== 'CANCELLED') throw fail('conflict', 'This meeting cannot be opened again')
    await db.meeting.update({ where: { id }, data: { status: 'PLANNED' } })
    await log(actor, id, 'opened again', { title: m.title }, { status: m.status })
    return { id }
  }
  if (m.status !== 'PLANNED') throw fail('conflict', 'This meeting is already closed')
  if (input.action === 'cancel') {
    await db.meeting.update({ where: { id }, data: { status: 'CANCELLED' } })
    await log(actor, id, 'cancelled', { title: m.title })
    return { id }
  }
  if (m.meetingDate > dayOf(new Date())) throw fail('invalid', 'The meeting is still to come')
  const total = await membersEntitled(db, m)
  if ((input.membersPresent ?? 0) > total) throw fail('invalid', `There are only ${total} members to attend`)
  if (input.action === 'held') {
    const needs = quorumNeeded(m.kind, total)
    if (input.membersPresent! < needs && !quorumWaived({ kind: m.kind, adjourned: !!m.adjournedFromId })) throw fail('conflict', `The quorum is ${needs} and ${input.membersPresent} were present. Adjourn the meeting to another day instead`)
    await db.meeting.update({ where: { id }, data: { status: 'HELD', membersTotal: total, membersPresent: input.membersPresent, chairedBy: input.chairedBy, minutes: input.minutes } })
    await log(actor, id, 'held', { title: m.title, membersPresent: input.membersPresent, chairedBy: input.chairedBy })
    return { id }
  }
  const gap = daysBetween(m.meetingDate, input.meetingDate)
  const general = meetingKind(m.kind).quorum !== 'MAJORITY'
  if (general ? gap < ADJOURN.from || gap > ADJOURN.to : gap < 1) throw fail('invalid', general ? `An adjourned meeting is held ${ADJOURN.from} to ${ADJOURN.to} days later` : 'Choose a later day')
  const next = await transaction(db, async (tx) => {
    const { count } = await tx.meeting.updateMany({ where: { id, status: 'PLANNED' }, data: { status: 'ADJOURNED', membersTotal: total, membersPresent: input.membersPresent } })
    if (!count) throw fail('conflict', 'This meeting is already closed')
    const row = await tx.meeting.create({ data: {
      societyId: actor.societyId, createdById: actor.userId, kind: m.kind, title: /\(adjourned\)$/.test(m.title) ? m.title : `${m.title} (adjourned)`, meetingDate: input.meetingDate, startTime: input.startTime, venue: input.venue,
      membersTotal: m.membersTotal, adjournedFromId: m.id,
    } })
    const items = await tx.meetingItem.findMany({ where: { meetingId: id }, orderBy: { sequence: 'asc' } })
    if (items.length) await tx.meetingItem.createMany({ data: items.map((i) => ({ societyId: actor.societyId, meetingId: row.id, sequence: i.sequence, title: i.title, details: i.details })) })
    return row
  })
  await log(actor, id, 'adjourned', { title: m.title, membersPresent: input.membersPresent, meetingDate: input.meetingDate }, { meetingDate: m.meetingDate })
  return { id: next.id }
}

// ── The agenda ──

async function openMeeting(db: SocietyDb, id: string) {
  const m = await find(db, id)
  if (m.status === 'CANCELLED' || m.status === 'ADJOURNED') throw fail('conflict', 'This meeting is closed')
  return m
}

export async function addItem(db: SocietyDb, actor: Actor, meetingId: string, input: z.infer<typeof MeetingItemSchema>) {
  await openMeeting(db, meetingId)
  const last = await db.meetingItem.aggregate({ where: { meetingId }, _max: { sequence: true } })
  const item = await db.meetingItem.create({ data: { ...input, societyId: actor.societyId, meetingId, sequence: (last._max.sequence ?? 0) + 1 } })
  await audit({ ...actor, entityType: 'meetingItem', entityId: item.id, action: 'created', newValues: input })
  return item
}

export async function updateItem(db: SocietyDb, actor: Actor, id: string, input: z.infer<typeof MeetingItemSchema>) {
  const old = await db.meetingItem.findUnique({ where: { id } })
  if (!old) throw fail('notFound', 'Agenda item not found')
  await openMeeting(db, old.meetingId)
  await db.meetingItem.update({ where: { id }, data: input })
  await audit({ ...actor, entityType: 'meetingItem', entityId: id, action: 'updated', newValues: input, oldValues: Object.fromEntries(Object.keys(input).map((k) => [k, old[k as keyof typeof old]])) })
}

export async function deleteItem(db: SocietyDb, actor: Actor, id: string) {
  const old = await db.meetingItem.findUnique({ where: { id } })
  if (!old) throw fail('notFound', 'Agenda item not found')
  const m = await openMeeting(db, old.meetingId)
  if (m.status === 'HELD') throw fail('conflict', 'The meeting has been held, so its agenda stays')
  await db.meetingItem.delete({ where: { id } })
  await audit({ ...actor, entityType: 'meetingItem', entityId: id, action: 'deleted', oldValues: { title: old.title } })
}

export async function orderItems(db: SocietyDb, actor: Actor, meetingId: string, ids: string[]) {
  const m = await openMeeting(db, meetingId)
  if (m.status === 'HELD') throw fail('conflict', 'The meeting has been held, so its agenda stays')
  const items = await db.meetingItem.findMany({ where: { meetingId }, select: { id: true } })
  if (items.length !== ids.length || new Set(ids).size !== ids.length || !items.every((i) => ids.includes(i.id))) throw fail('conflict', 'The agenda has changed. Reload the page and try again')
  await transaction(db, async (tx) => { for (const [i, id] of ids.entries()) await tx.meetingItem.update({ where: { id }, data: { sequence: i + 1 } }) })
  await log(actor, meetingId, 'agenda reordered', { title: m.title })
}
