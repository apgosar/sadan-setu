import { describe, expect, it } from 'vitest'
import { describeEntry } from '@/lib/history'

describe('the change history in words', () => {
  it('lists only what differs in a change, with readable names and amounts', () => {
    const e = describeEntry({
      entityType: 'unit', entityId: 'u1', action: 'updated',
      oldValues: { id: 'u1', unitNumber: 'A-101', occupancy: 'OWNER_OCCUPIED', openingBalancePaise: 0, carpetAreaSqft: 640, updatedAt: '2026-01-01T00:00:00.000Z' },
      newValues: { unitNumber: 'A-101', occupancy: 'TENANTED', openingBalancePaise: 150_000, carpetAreaSqft: 640 },
    })
    expect(e.title).toBe('Unit changed')
    expect(e.about).toBe('A-101')
    expect(e.changes).toEqual([
      { label: 'Who lives here', before: 'Owner occupied', after: 'Tenanted' },
      { label: 'Dues brought forward', before: '₹0.00', after: '₹1,500.00' },
    ])
  })
  it('keeps everything a deleted record held, under the names used on its form', () => {
    const e = describeEntry({ entityType: 'owner', entityId: 'o1', action: 'deleted', oldValues: { id: 'o1', unitId: 'u1', name: 'Asha Rao', fromDate: '2020-04-01T00:00:00.000Z' }, newValues: null }, ['A-101'])
    expect(e.title).toBe('Owner deleted')
    expect(e.about).toBe('A-101 · Asha Rao')
    expect(e.changes).toEqual([{ label: 'Owner since', before: '01/04/2020', after: null }])
  })
  it('hides most of a PAN, also in entries written before it was masked', () => {
    const e = describeEntry({ entityType: 'society', entityId: 's1', action: 'updated', oldValues: null, newValues: { pan: 'ABCDE1234F' } })
    expect(e.changes).toEqual([{ label: 'PAN', before: null, after: '******234F' }])
  })
  it('shows bill lines with their amounts', () => {
    const e = describeEntry({ entityType: 'bill', entityId: 'b1', action: 'lines changed', oldValues: { lines: [{ name: 'Water', amountPaise: 30_000 }] }, newValues: { lines: [{ name: 'Water', amount: 45_000 }] } }, ['A-101', 'B/26-27/0001'])
    expect(e.changes).toEqual([{ label: 'Lines', before: 'Water ₹300.00', after: 'Water ₹450.00' }])
  })
})
