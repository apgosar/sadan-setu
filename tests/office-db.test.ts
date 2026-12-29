import { beforeEach, expect, it } from 'vitest'
import { addDays, dayOf, utcDay } from '@/lib/billing/periods'
import { actOnDeadline, addStandardDeadlines, createDeadline, deadlineSummary, deleteDeadline } from '@/lib/office/deadlines'
import { actOnLetter, createLetter, deleteLetter, updateLetter } from '@/lib/office/letters'
import { actOnMeeting, addItem, createMeeting, deleteMeeting, orderItems, updateItem } from '@/lib/office/meetings'
import { saveAttachedDocument } from '@/lib/documents'
import { loadReport } from '@/lib/reports/registry'
import { describeDb, resetDb, seedSociety } from './helpers/db'

const today = dayOf(new Date())
async function setup(units = 3) {
  const s = await seedSociety({ units })
  return { ...s, actor: { societyId: s.society.id, userId: s.user.id } }
}

describeDb('deadlines', () => {
  beforeEach(resetDb)

  it('brings the next one when a repeating one is done, and takes it back on undo', async () => {
    const { db, actor } = await setup()
    const d = await createDeadline(db, actor, { title: 'Audit', basis: null, dueDate: utcDay(2026, 6, 31), repeatMonths: 12, remindDays: 30 })
    await actOnDeadline(db, actor, d.id, { action: 'done', doneOn: utcDay(2026, 6, 20), doneNote: null })
    const next = await db.deadline.findFirstOrThrow({ where: { previousId: d.id } })
    expect(next.dueDate).toEqual(utcDay(2027, 6, 31))
    await expect(actOnDeadline(db, actor, d.id, { action: 'done', doneOn: utcDay(2026, 6, 20), doneNote: null })).rejects.toThrow(/already done/)
    await expect(deleteDeadline(db, actor, d.id)).rejects.toThrow(/stays in the record/)
    await actOnDeadline(db, actor, d.id, { action: 'undo' })
    expect(await db.deadline.count()).toBe(1)
  })

  it('adds the standard ones once, and only to this society', async () => {
    const a = await setup(), b = await setup()
    expect(await addStandardDeadlines(a.db, a.actor, [{ key: 'agm', dueDate: addDays(today, -1) }, { key: 'lift', dueDate: addDays(today, 5) }, { key: 'nonsense', dueDate: today }])).toBe(2)
    await expect(addStandardDeadlines(a.db, a.actor, [{ key: 'agm', dueDate: today }])).rejects.toThrow(/already on the list/)
    await expect(addStandardDeadlines(a.db, a.actor, [{ key: 'insurance', dueDate: null }])).rejects.toThrow(/Enter the date for/)
    expect(await deadlineSummary(a.db)).toMatchObject({ overdue: 1, soon: 1 })
    expect(await deadlineSummary(b.db)).toEqual({ overdue: 0, soon: 0, next: null })
  })
})

describeDb('letters', () => {
  beforeEach(resetDb)

  it('is a draft until issued, then numbered and fixed', async () => {
    const { db, actor, units } = await setup()
    await db.ownership.create({ data: { societyId: actor.societyId, unitId: units[0].id, name: 'Asha Rao' } })
    const l = await createLetter(db, actor, { kind: 'RESIDENCE', unitId: units[0].id })
    expect(l).toMatchObject({ status: 'DRAFT', number: null })
    expect(l.body).toMatch(/Asha Rao is a member/)
    const text = { letterDate: utcDay(2026, 4, 1), toName: 'The Manager', subject: 'Residence', body: 'Lives here since _____' }
    await updateLetter(db, actor, l.id, text)
    await expect(actOnLetter(db, actor, l.id, { action: 'issue' })).rejects.toThrow(/blanks/)
    await updateLetter(db, actor, l.id, { ...text, body: 'Lives here' })
    await actOnLetter(db, actor, l.id, { action: 'issue' })
    expect(await db.letter.findUnique({ where: { id: l.id } })).toMatchObject({ status: 'ISSUED', number: 'L/26-27/0001' })
    await expect(updateLetter(db, actor, l.id, text)).rejects.toThrow(/already issued/)
    await expect(deleteLetter(db, actor, l.id)).rejects.toThrow(/already issued/)
    await actOnLetter(db, actor, l.id, { action: 'cancel', cancelNote: 'Wrong name' })
    expect((await db.letter.findUnique({ where: { id: l.id } }))?.status).toBe('CANCELLED')
  })

  it('gives no no-dues certificate to a unit that owes, not even a draft made before it owed', async () => {
    const { db, actor, units } = await setup()
    const l = await createLetter(db, actor, { kind: 'NO_DUES', unitId: units[0].id })
    await updateLetter(db, actor, l.id, { letterDate: today, toName: 'x', subject: 'x', body: 'x' })
    await db.unit.update({ where: { id: units[0].id }, data: { openingBalancePaise: 5_000 } })
    await expect(createLetter(db, actor, { kind: 'NO_DUES', unitId: units[0].id })).rejects.toThrow(/owes/)
    await expect(actOnLetter(db, actor, l.id, { action: 'issue' })).rejects.toThrow(/owes/)
    const other = await setup()
    await expect(createLetter(other.db, other.actor, { kind: 'RESIDENCE', unitId: units[0].id })).rejects.toThrow(/Unit not found/)
  })
})

describeDb('meetings', () => {
  beforeEach(resetDb)
  const plan = { kind: 'AGM', title: null, meetingDate: addDays(today, -2), startTime: '18:30', venue: 'Hall', noticeDate: addDays(today, -20), membersTotal: null, standardAgenda: true }

  it('is held only with its quorum; adjourned with its agenda, it goes ahead with whoever comes', async () => {
    const { db, actor } = await setup(6)
    const m = await createMeeting(db, actor, plan)
    const items = await db.meetingItem.count({ where: { meetingId: m.id } })
    expect(items).toBeGreaterThan(4)
    const held = { action: 'held' as const, membersPresent: 3, chairedBy: 'Asha', minutes: null }
    await expect(actOnMeeting(db, actor, m.id, held)).rejects.toThrow(/quorum is 4/)
    await expect(actOnMeeting(db, actor, m.id, { ...held, membersPresent: 7 })).rejects.toThrow(/only 6/)
    const adjourn = { action: 'adjourn' as const, startTime: '18:30', venue: 'Hall', membersPresent: 3 }
    await expect(actOnMeeting(db, actor, m.id, { ...adjourn, meetingDate: addDays(today, 1) })).rejects.toThrow(/7 to 30 days/)
    const { id } = await actOnMeeting(db, actor, m.id, { ...adjourn, meetingDate: addDays(today, 5) })
    expect(await db.meetingItem.count({ where: { meetingId: id } })).toBe(items)
    await expect(actOnMeeting(db, actor, id, held)).rejects.toThrow(/still to come/)
    await db.meeting.update({ where: { id }, data: { meetingDate: today } })
    await actOnMeeting(db, actor, id, held)
    expect((await db.meeting.findUnique({ where: { id } }))?.status).toBe('HELD')
    await expect(deleteMeeting(db, actor, id)).rejects.toThrow(/stays in the record/)
    const society = await db.society.findUniqueOrThrow({ where: { id: actor.societyId } })
    const { table } = await loadReport('resolutions', 'AUDITOR', { db, society }, { from: addDays(today, -9).toISOString().slice(0, 10), to: today.toISOString().slice(0, 10) })
    expect(table.rows).toHaveLength(items)
  })

  it('keeps the agenda in the order given, and inside the society', async () => {
    const a = await setup(), b = await setup()
    const m = await createMeeting(a.db, a.actor, { ...plan, standardAgenda: false })
    const blank = { details: null, resolution: null, proposedBy: null, secondedBy: null, votesFor: null, votesAgainst: null, result: null }
    const one = await addItem(a.db, a.actor, m.id, { title: 'One', ...blank })
    const two = await addItem(a.db, a.actor, m.id, { title: 'Two', ...blank })
    await orderItems(a.db, a.actor, m.id, [two.id, one.id])
    expect((await a.db.meetingItem.findMany({ orderBy: { sequence: 'asc' } })).map((i) => i.title)).toEqual(['Two', 'One'])
    await expect(orderItems(a.db, a.actor, m.id, [two.id])).rejects.toThrow(/changed/)
    await expect(updateItem(b.db, b.actor, one.id, { title: 'x', ...blank })).rejects.toThrow(/not found/)
    const form = new FormData()
    form.set('file', new File([Buffer.from('%PDF-1.4 x')], 'n.pdf')); form.set('kind', 'MEETING_NOTICE')
    await expect(saveAttachedDocument(b.db, b.actor, 'meeting', m.id, form)).rejects.toThrow(/Meeting not found/)
    const doc = await saveAttachedDocument(a.db, a.actor, 'meeting', m.id, form)
    expect(doc).toMatchObject({ entityType: 'meeting', entityId: m.id, unitId: null })
  })
})
