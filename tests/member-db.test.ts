import { beforeEach, expect, it } from 'vitest'
import { societyDb } from '@/lib/db'
import { assertMayRead, assertMyUnit, enrolMember, mayReadDocument, memberSocieties, memberUnits, myComplaint } from '@/lib/member/access'
import { ComplaintSchema, createComplaint, memberReply, MemberReplySchema, officeReply, ReplySchema } from '@/lib/member/complaints'
import { createNotice, NoticeSchema, publishNotice, sendNotice, updateNotice, withdrawNotice } from '@/lib/member/notices'
import { myComplaints, myUnits, shownNotices } from '@/lib/member/portal'
import { addOfficeBearer } from '@/lib/office-bearers'
import { OfficeBearerSchema } from '@/lib/society'
import { defaultSeat } from '@/lib/seat'
import { describeDb, getDb, resetDb, seedSociety } from './helpers/db'

const MOBILE = '9820012345'

/** A society that lets members sign in; Anita owns A-101, someone else A-102 */
async function setup(on = true) {
  const { prisma } = await getDb()
  const s = await seedSociety()
  await prisma.society.update({ where: { id: s.society.id }, data: { memberLoginOn: on } })
  const own = (unit: number, name: string, mobile: string | null, extra = {}) => s.db.ownership.create({ data: { societyId: s.society.id, unitId: s.units[unit].id, name, mobile, ...extra } })
  const mine = await own(0, 'Anita Gokhale', MOBILE)
  await own(1, 'Vijay Shah', '9820054321')
  return { ...s, prisma, own, mine, office: { societyId: s.society.id, userId: s.user.id } }
}
const member = { mobile: MOBILE, role: 'MEMBER' }

describeDb('who is a member', () => {
  beforeEach(resetDb)

  it('gives an owner on record a seat, only where members may sign in', async () => {
    const s = await setup()
    const closed = await seedSociety()
    await closed.db.ownership.create({ data: { societyId: closed.society.id, unitId: closed.units[0].id, name: 'Anita', mobile: MOBILE } })
    expect(await memberSocieties(MOBILE)).toEqual([s.society.id])
    expect(await memberSocieties('')).toEqual([])
    await enrolMember(MOBILE)
    await enrolMember(MOBILE)
    const user = await s.prisma.user.findUniqueOrThrow({ where: { mobile: MOBILE }, include: { memberships: true } })
    expect(user).toMatchObject({ name: 'Anita Gokhale', isPlatformAdmin: false, password: null })
    expect(user.memberships.map((m) => [m.societyId, m.role])).toEqual([[s.society.id, 'MEMBER']])
    expect(await defaultSeat(user)).toEqual({ societyId: s.society.id, role: 'MEMBER' })
    await enrolMember('9820000000') // nobody's number
    expect(await s.prisma.user.count({ where: { mobile: '9820000000' } })).toBe(0)
  })

  it('closes the door when the flat is sold, or the society stops it', async () => {
    const s = await setup()
    await enrolMember(MOBILE)
    const user = await s.prisma.user.findUniqueOrThrow({ where: { mobile: MOBILE } })
    await s.prisma.society.update({ where: { id: s.society.id }, data: { memberLoginOn: false } })
    expect(await defaultSeat(user)).toBeNull()
    await s.prisma.society.update({ where: { id: s.society.id }, data: { memberLoginOn: true } })
    await s.db.ownership.update({ where: { id: s.mine.id }, data: { toDate: new Date() } })
    expect(await defaultSeat(user)).toBeNull()
    expect(await memberUnits(s.db, MOBILE)).toEqual([])
  })

  it('leaves an office bearer who owns a flat as they are, and lets a member become one', async () => {
    const s = await setup()
    await s.own(1, 'Secretary', s.user.mobile)
    await enrolMember(s.user.mobile)
    expect(await s.db.societyMembership.findFirst({ where: { userId: s.user.id } })).toMatchObject({ role: 'SECRETARY' })
    await enrolMember(MOBILE)
    await addOfficeBearer(s.society.id, s.user.id, OfficeBearerSchema.parse({ name: 'Anita Gokhale', mobile: MOBILE, role: 'TREASURER' }))
    const seats = await s.db.societyMembership.findMany({ where: { user: { mobile: MOBILE } } })
    expect(seats.map((m) => m.role)).toEqual(['TREASURER'])
  })
})

describeDb('what a member can open', () => {
  beforeEach(resetDb)

  it('is their own unit, from the day they owned it', async () => {
    const s = await setup()
    await s.db.ownership.update({ where: { id: s.mine.id }, data: { fromDate: new Date('2026-04-01') } })
    const [mine, other] = s.units
    await expect(assertMayRead(s.db, member, { unitId: mine.id, dated: new Date('2026-05-01') })).resolves.toBeUndefined()
    await expect(assertMayRead(s.db, member, { unitId: mine.id, dated: new Date('2026-03-01') })).rejects.toMatchObject({ kind: 'notFound' })
    await expect(assertMayRead(s.db, member, { unitId: other.id })).rejects.toMatchObject({ kind: 'notFound' })
    await expect(assertMayRead(s.db, member, null)).rejects.toMatchObject({ kind: 'notFound' })
    await expect(assertMayRead(s.db, { mobile: s.user.mobile, role: 'AUDITOR' }, { unitId: other.id })).resolves.toBeUndefined()
    await expect(assertMyUnit(s.db, MOBILE, other.id)).rejects.toThrow('Choose a unit of your own')
    const pay = (unitId: string, paidOn: string, receiptNo: string) => s.db.payment.create({ data: { societyId: s.society.id, unitId, amountPaise: 100_00, paidOn: new Date(paidOn), mode: 'UPI', receiptNo } })
    await pay(mine.id, '2026-05-02', 'R1'); await pay(mine.id, '2026-02-02', 'R2'); await pay(other.id, '2026-05-02', 'R3')
    const units = await myUnits(s.db, s.society, MOBILE)
    expect(units.map((u) => [u.unitNumber, u.payments.map((p) => p.receiptNo)])).toEqual([['A-101', ['R1']]])
  })

  it('is no document but a shown notice\'s paper and the photos of their own complaint', async () => {
    const s = await setup()
    const n = await createNotice(s.db, s.office, NoticeSchema.parse({ title: 'Water off', body: 'On Sunday', showUntil: '' }))
    const doc = (entityType: string | null, entityId: string | null) => mayReadDocument(s.db, member, { entityType, entityId })
    expect(await doc('notice', n.id)).toBe(false)
    await publishNotice(s.db, s.office, n.id, false)
    expect(await doc('notice', n.id)).toBe(true)
    await withdrawNotice(s.db, s.office, n.id)
    expect(await doc('notice', n.id)).toBe(false)
    const mine = await createComplaint(s.db, s.office, 'Anita', ComplaintSchema.parse({ unitId: s.units[0].id, category: 'LIFT', subject: 'Stuck' }))
    const theirs = await createComplaint(s.db, s.office, 'Vijay', ComplaintSchema.parse({ unitId: s.units[1].id, category: 'LIFT', subject: 'Stuck' }))
    expect(await doc('complaint', mine.id)).toBe(true)
    expect(await doc('complaint', theirs.id)).toBe(false)
    for (const [type, id] of [['meeting', 'x'], ['certificate', 'x'], ['proposal', 'x'], [null, null]] as const) expect(await doc(type, id)).toBe(false)
  })
})

describeDb('notices', () => {
  beforeEach(resetDb)

  it('go to members when published, one message to each number, until their last day', async () => {
    const s = await setup()
    const extra = await s.db.unit.create({ data: { societyId: s.society.id, buildingId: s.building.id, floorNumber: 1, unitNumber: 'A-103' } })
    await s.db.ownership.create({ data: { societyId: s.society.id, unitId: extra.id, name: 'Anita Gokhale', mobile: MOBILE } })
    await s.db.unit.create({ data: { societyId: s.society.id, buildingId: s.building.id, floorNumber: 1, unitNumber: 'A-104' } })
    const n = await createNotice(s.db, s.office, NoticeSchema.parse({ title: 'Water\n off', body: 'On Sunday', showUntil: '' }))
    expect(n.title).toBe('Water off')
    expect(await shownNotices(s.db)).toEqual([])
    expect(await publishNotice(s.db, s.office, n.id, true)).toEqual({ queued: 2, noMobile: 1 })
    await sendNotice(s.db, s.society.id, n.id)
    expect((await s.db.noticeDelivery.findMany({ orderBy: { status: 'asc' } })).map((d) => d.status)).toEqual(['NO_MOBILE', 'SIMULATED', 'SIMULATED'])
    expect((await shownNotices(s.db)).map((x) => x.id)).toEqual([n.id])
    await expect(updateNotice(s.db, s.office, n.id, NoticeSchema.parse({ title: 'x', body: 'y', showUntil: '' }))).rejects.toMatchObject({ kind: 'conflict' })
    await expect(publishNotice(s.db, s.office, n.id, true)).rejects.toMatchObject({ kind: 'conflict' })
    await s.db.notice.update({ where: { id: n.id }, data: { showUntil: new Date('2020-01-01') } })
    expect(await shownNotices(s.db)).toEqual([])
  })
})

describeDb('complaints', () => {
  beforeEach(resetDb)

  it('are numbered, answered, closed and opened again', async () => {
    const s = await setup()
    await enrolMember(MOBILE)
    const user = await s.prisma.user.findUniqueOrThrow({ where: { mobile: MOBILE } })
    const me = { societyId: s.society.id, userId: user.id }
    const c = await createComplaint(s.db, me, user.name, ComplaintSchema.parse({ unitId: s.units[0].id, category: 'WATER', subject: 'No water' }))
    expect(c.number).toMatch(/^C\/\d\d-\d\d\/0001$/)
    await officeReply(s.db, s.office, c.id, 'Secretary', ReplySchema.parse({ text: 'Pump repaired', status: 'DONE' }))
    expect(await s.db.complaint.findUnique({ where: { id: c.id } })).toMatchObject({ status: 'DONE', closedAt: expect.any(Date) })
    await expect(memberReply(s.db, me, c.id, user.name, MemberReplySchema.parse({ text: 'Thanks' }))).rejects.toMatchObject({ kind: 'conflict' })
    await memberReply(s.db, me, c.id, user.name, MemberReplySchema.parse({ text: 'Still no water', notSolved: true }))
    expect(await s.db.complaint.findUnique({ where: { id: c.id } })).toMatchObject({ status: 'OPEN', closedAt: null })
    await expect(officeReply(s.db, s.office, c.id, 'Secretary', ReplySchema.parse({ status: 'OPEN' }))).rejects.toMatchObject({ kind: 'invalid' })
    expect(ReplySchema.safeParse({ text: '', status: '' }).success).toBe(false)
    expect((await s.db.complaintUpdate.findMany({ orderBy: { createdAt: 'asc' } })).map((u) => [u.fromOffice, u.status])).toEqual([[true, 'DONE'], [false, 'OPEN']])
  })

  it('stay between the member and the office', async () => {
    const s = await setup()
    const make = (unit: number) => createComplaint(s.db, s.office, 'x', ComplaintSchema.parse({ unitId: s.units[unit].id, category: 'NOISE', subject: 'Loud' }))
    const [mine, theirs] = [await make(0), await make(1)]
    expect((await myComplaints(s.db, MOBILE)).map((c) => c.id)).toEqual([mine.id])
    await expect(myComplaint(s.db, MOBILE, theirs.id)).rejects.toMatchObject({ kind: 'notFound' })
    const outside = await seedSociety()
    await expect(myComplaint(societyDb(outside.society.id), MOBILE, mine.id)).rejects.toMatchObject({ kind: 'notFound' })
  })
})
