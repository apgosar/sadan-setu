import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createRun, issueRun } from '@/lib/billing/runs'
import { utcDay } from '@/lib/billing/periods'
import { deleteRecord } from '@/lib/records'
import { requestLoginOtp } from '@/lib/otp'
import { deleteBuilding, deleteUnit, setUnitInUse } from '@/lib/units'
import { describeDb, getDb, resetDb, seedSociety } from './helpers/db'

const RUN = { periodStart: utcDay(2026, 3, 1), billDate: utcDay(2026, 3, 1), dueDate: utcDay(2026, 3, 15) }
const setup = async () => {
  const s = await seedSociety({ units: 3 })
  await s.db.billHead.create({ data: { societyId: s.society.id, name: 'Service charges', method: 'FIXED', ratePaise: 100_000 } })
  return { ...s, actor: { societyId: s.society.id, userId: s.user.id } }
}

describeDb('records that must not vanish', () => {
  beforeEach(resetDb)

  it('deletes a unit entered by mistake, but not one with a bill, a payment or a share certificate', async () => {
    const { db, actor, society, units: [a, b, c] } = await setup()
    await db.payment.create({ data: { societyId: society.id, unitId: a.id, amountPaise: 100, paidOn: new Date(), mode: 'CASH' } })
    await db.shareCertificate.create({ data: { societyId: society.id, unitId: b.id, certificateNo: '1', holderNames: ['Asha'] } })
    await expect(deleteUnit(db, actor, a.id)).rejects.toThrow(/cannot be deleted/)
    await expect(deleteUnit(db, actor, b.id)).rejects.toThrow(/cannot be deleted/)
    await deleteUnit(db, actor, c.id)
    expect(await db.unit.count()).toBe(2)
    expect(await db.payment.count()).toBe(1)
  })

  it('keeps a unit and a building with issued bills, even if code goes straight to the database', async () => {
    const { db, actor, building, units } = await setup()
    await issueRun(db, actor, (await createRun(db, actor, RUN)).id)
    await expect(deleteUnit(db, actor, units[0].id)).rejects.toThrow(/cannot be deleted/)
    await expect(deleteBuilding(db, actor, building.id)).rejects.toThrow(/cannot be deleted/)
    await expect(db.unit.delete({ where: { id: units[0].id } })).rejects.toThrow()
    await expect(db.building.delete({ where: { id: building.id } })).rejects.toThrow()
    expect(await db.bill.count()).toBe(3)
  })

  it('still deletes a building just laid out, and a whole society with its accounts', async () => {
    const { db, actor, society } = await setup()
    const empty = await db.building.create({ data: { societyId: society.id, name: 'B', totalFloors: 1 } })
    await deleteBuilding(db, actor, empty.id)
    await issueRun(db, actor, (await createRun(db, actor, RUN)).id)
    const { prisma } = await getDb()
    await prisma.society.delete({ where: { id: society.id } })
    expect(await prisma.bill.count()).toBe(0)
  })

  it('leaves a unit not in use out of new bills, and keeps its account', async () => {
    const { db, actor, units } = await setup()
    const draft = await createRun(db, actor, RUN)
    await expect(setUnitInUse(db, actor, units[0].id, false)).rejects.toThrow(/draft bills for/)
    await issueRun(db, actor, draft.id)
    await setUnitInUse(db, actor, units[0].id, false)
    const next = await createRun(db, actor, { periodStart: utcDay(2026, 4, 1), billDate: utcDay(2026, 4, 1), dueDate: utcDay(2026, 4, 15) })
    expect(await db.bill.count({ where: { runId: next.id } })).toBe(2)
    expect(await db.bill.count({ where: { unitId: units[0].id } })).toBe(1)
  })

  it('keeps a share certificate that has a transfer history', async () => {
    const { db, actor, society, units } = await setup()
    const certificate = await db.shareCertificate.create({ data: { societyId: society.id, unitId: units[0].id, certificateNo: '1', holderNames: ['Asha'] } })
    await db.shareTransfer.create({ data: { societyId: society.id, certificateId: certificate.id, fromNames: ['Asha'], toNames: ['Ravi'], reason: 'SALE', transferDate: new Date() } })
    await expect(deleteRecord(db, actor, 'certificate', certificate.id)).rejects.toThrow(/transfer history/)
  })

  it('shows a society only its own change history', async () => {
    const a = await setup()
    const b = await setup()
    await deleteUnit(a.db, a.actor, a.units[0].id)
    expect(await a.db.auditLog.count()).toBe(1)
    expect(await b.db.auditLog.count()).toBe(0)
  })
})

describeDb('asking for a sign-in code', () => {
  beforeEach(resetDb)
  afterEach(() => vi.unstubAllEnvs())
  const from = { headers: { get: () => null } }

  it('says so when the live site cannot send WhatsApp codes, the same for every number', async () => {
    const { user } = await seedSociety()
    vi.stubEnv('GUPSHUP_API_KEY', '')
    vi.stubEnv('NODE_ENV', 'production')
    await expect(requestLoginOtp(user.mobile!, from)).rejects.toThrow(/not available yet/)
    await expect(requestLoginOtp('9123456780', from)).rejects.toThrow(/not available yet/)
  })
})
