import { beforeEach, describe, expect, it } from 'vitest'
import { ConsentSchema, consentRegister, PercentSchema, recordConsents, saveStep, stepList, StepSchema } from '@/lib/redev/consent'
import { consentCount, consentsNeeded, REDEV_STEPS, stepState } from '@/lib/redev/steps'
import { saveAttachedDocument } from '@/lib/documents'
import { describeDb, resetDb, seedSociety } from './helpers/db'

describe('counting consents', () => {
  it('needs the percent of all members, rounded up', () => {
    expect([[100, 51], [61, 51], [10, 51], [3, 51], [200, 51], [40, 75], [0, 51]].map(([m, p]) => consentsNeeded(m, p))).toEqual([51, 32, 6, 2, 102, 30, 0])
  })
  it('counts one for each unit, and not those whose owner changed', () => {
    const row = (vote: string | null, consent: string, changedOwner = false) => ({ vote, consent, changedOwner })
    expect(consentCount([row('FOR', 'GIVEN'), row('FOR', 'GIVEN', true), row(null, 'GIVEN'), row('AGAINST', 'REFUSED')], 51)).toEqual({ members: 4, needed: 3, given: 2, short: 1, refused: 1, votedFor: 2, votedAgainst: 1, withoutVote: 1, ownerChanged: 1 })
  })
  it('keeps every step\'s key its own, and says what is overdue', () => {
    expect(new Set(REDEV_STEPS.map((s) => s.key)).size).toBe(REDEV_STEPS.length)
    expect(stepState({ status: 'TODO', dueDate: '2026-10-01' }, '2026-10-02')).toBe('OVERDUE')
    expect(stepState({ status: 'TODO', dueDate: '2026-10-02' }, '2026-10-02')).toBe('TODO')
    expect(stepState({ status: 'DONE', dueDate: '2026-10-01' }, '2026-10-02')).toBe('DONE')
  })
  it('refuses half an answer', () => {
    const ok = (extra: object) => ConsentSchema.safeParse({ unitIds: ['u'], votedOn: '', consentOn: '', ...extra }).success
    expect([ok({}), ok({ vote: 'FOR' }), ok({ consent: 'GIVEN' }), ok({ vote: 'FOR', votedOn: '2099-01-01' }), ok({ consent: 'MAYBE' })]).toEqual([false, false, false, false, false])
    expect([ok({ vote: 'FOR', votedOn: '2026-10-01' }), ok({ vote: 'ABSENT' }), ok({ consent: 'PENDING' })]).toEqual([true, true, true])
    expect(PercentSchema.safeParse({ percent: '50' }).success).toBe(false)
  })
})

describeDb('votes, consents and steps', () => {
  beforeEach(resetDb)
  const input = (unitIds: string[], extra: object) => ConsentSchema.parse({ unitIds, votedOn: '', consentOn: '', ...extra })

  it('records for many units at once, and leaves alone what is not given', async () => {
    const s = await seedSociety({ units: 3 })
    const actor = { societyId: s.society.id, userId: s.user.id }
    const ids = s.units.map((u) => u.id)
    expect(await recordConsents(s.db, actor, input(ids, { vote: 'FOR', votedOn: '2026-10-01' }))).toBe(3)
    await recordConsents(s.db, actor, input([ids[0]], { consent: 'GIVEN', consentOn: '2026-10-05' }))
    const rows = await consentRegister(s.db)
    expect(rows.map((r) => [r.vote, r.votedOn, r.consent, r.changedOwner])).toEqual([['FOR', '2026-10-01', 'GIVEN', false], ['FOR', '2026-10-01', 'PENDING', false], ['FOR', '2026-10-01', 'PENDING', false]])
    await recordConsents(s.db, actor, input([ids[0]], { vote: 'NONE', consent: 'PENDING' }))
    expect((await consentRegister(s.db))[0]).toMatchObject({ vote: null, votedOn: null, consent: 'PENDING', consentOn: null })
    expect(await s.db.auditLog.count({ where: { entityType: 'redevConsent' } })).toBe(5)
  })

  it('does not count the consent of someone who has sold', async () => {
    const s = await seedSociety({ units: 1 })
    const actor = { societyId: s.society.id, userId: s.user.id }
    const own = (name: string) => s.db.ownership.create({ data: { societyId: s.society.id, unitId: s.units[0].id, name } })
    const old = await own('Ramesh Patil')
    await recordConsents(s.db, actor, input([s.units[0].id], { consent: 'GIVEN', consentOn: '2026-10-05' }))
    await s.db.ownership.update({ where: { id: old.id }, data: { toDate: new Date() } })
    await own('Neha Shah')
    const rows = await consentRegister(s.db)
    expect(rows[0]).toMatchObject({ givenBy: 'Ramesh Patil', changedOwner: true })
    expect(consentCount(rows, 51).given).toBe(0)
    await recordConsents(s.db, actor, input([s.units[0].id], { consent: 'GIVEN', consentOn: '2026-10-06' }))
    expect(consentCount(await consentRegister(s.db), 51).given).toBe(1)
  })

  it('keeps societies apart', async () => {
    const [a, b] = [await seedSociety(), await seedSociety()]
    const actor = { societyId: a.society.id, userId: a.user.id }
    await expect(recordConsents(a.db, actor, input([b.units[0].id], { vote: 'ABSENT' }))).rejects.toMatchObject({ kind: 'invalid' })
    await saveStep(a.db, actor, 'papers', StepSchema.parse({ status: 'DONE', doneOn: '2026-10-01' }))
    expect((await stepList(a.db)).filter((x) => x.status === 'DONE').map((x) => x.key)).toEqual(['papers'])
    expect((await stepList(b.db)).every((x) => x.status === 'TODO')).toBe(true)
  })

  it('moves a step on and back, and keeps its papers on a step that exists', async () => {
    const s = await seedSociety()
    const actor = { societyId: s.society.id, userId: s.user.id }
    await saveStep(s.db, actor, 'tender', StepSchema.parse({ status: 'TODO', dueDate: '2026-11-01', note: 'Three bids' }))
    await saveStep(s.db, actor, 'tender', StepSchema.parse({ status: 'DONE', doneOn: '2026-10-28', note: '' }))
    const step = async () => (await stepList(s.db)).find((x) => x.key === 'tender')
    expect(await step()).toMatchObject({ status: 'DONE', dueDate: '2026-11-01', doneOn: '2026-10-28', note: null })
    await saveStep(s.db, actor, 'tender', StepSchema.parse({ status: 'TODO', dueDate: '' }))
    expect(await step()).toMatchObject({ status: 'TODO', dueDate: null, doneOn: null })
    await expect(saveStep(s.db, actor, 'no-such-step', StepSchema.parse({ status: 'NOT_NEEDED' }))).rejects.toMatchObject({ kind: 'notFound' })
    await expect(saveAttachedDocument(s.db, actor, 'redevStep', 'no-such-step', new FormData())).rejects.toMatchObject({ kind: 'notFound' })
  })
})
