import { beforeEach, describe, expect, it } from 'vitest'
import { scopeArgs } from '@/lib/tenancy'
import { describeDb, resetDb, seedSociety } from './helpers/db'

describe('scopeArgs adds the society to every query', () => {
  it('adds it to reads, counts, updates and deletes, keeping the caller filter', () => {
    for (const op of ['findMany', 'findFirst', 'findUnique', 'count', 'update', 'updateMany', 'delete', 'deleteMany']) {
      expect(scopeArgs(op, { where: { id: 'u1' } }, 's1').where).toEqual({ id: 'u1', societyId: 's1' })
    }
    expect(scopeArgs('findMany', {}, 's1').where).toEqual({ societyId: 's1' })
  })
  it('overrides a society the caller passed', () => {
    expect(scopeArgs('findMany', { where: { societyId: 'other' } }, 's1').where).toEqual({ societyId: 's1' })
    expect(scopeArgs('create', { data: { societyId: 'other', name: 'A' } }, 's1').data).toEqual({ societyId: 's1', name: 'A' })
  })
  it('stamps every row of a bulk create, and both sides of an upsert', () => {
    expect(scopeArgs('createMany', { data: [{ a: 1 }, { a: 2 }] }, 's1').data).toEqual([{ a: 1, societyId: 's1' }, { a: 2, societyId: 's1' }])
    const up = scopeArgs('upsert', { where: { id: 'x' }, create: { a: 1 }, update: { a: 2 } }, 's1')
    expect(up.where).toEqual({ id: 'x', societyId: 's1' })
    expect(up.create).toEqual({ a: 1, societyId: 's1' })
    expect(up.update).toEqual({ a: 2 })
  })
})

describeDb('one society never sees another', () => {
  beforeEach(resetDb)

  it('lists, finds, updates and deletes only its own units', async () => {
    const a = await seedSociety({ units: 2 })
    const b = await seedSociety({ units: 3 })
    expect(await a.db.unit.count()).toBe(2)
    expect(await b.db.unit.count()).toBe(3)
    const other = b.units[0]
    expect(await a.db.unit.findUnique({ where: { id: other.id } })).toBeNull()
    await expect(a.db.unit.update({ where: { id: other.id }, data: { notes: 'x' } })).rejects.toThrow()
    expect((await a.db.unit.deleteMany({ where: { id: other.id } })).count).toBe(0)
    expect(await b.db.unit.findUnique({ where: { id: other.id } })).not.toBeNull()
  })

  it('files a new record under its own society whatever the caller passed', async () => {
    const a = await seedSociety()
    const b = await seedSociety()
    const slot = await a.db.parkingSlot.create({ data: { societyId: b.society.id, code: 'P1' } })
    expect(slot.societyId).toBe(a.society.id)
    expect(await b.db.parkingSlot.count()).toBe(0)
  })
})
