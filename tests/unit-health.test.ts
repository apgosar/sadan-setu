import { describe, expect, it } from 'vitest'
import { unitHealth, type UnitFacts } from '@/lib/unit-health'

const today = new Date('2026-06-15T00:00:00Z')
const complete: UnitFacts = {
  category: 'FLAT', occupancy: 'OWNER_OCCUPIED', openingBalancePaise: 0,
  owners: [{ name: 'Ramesh Patil', toDate: null }, { name: 'Sunita Patil', toDate: null }],
  certificates: [{ status: 'CURRENT', holderNames: ['Ramesh  Patil', 'sunita patil'] }],
  chainAgreements: [{ sequence: 1, hasCopy: true }],
  nominations: [{}],
  rentAgreements: [],
}
const codes = (u: UnitFacts) => unitHealth(u, today).warnings.map((w) => w.code)
const tenanted = (endDate: string, policeVerified = true): UnitFacts => ({
  ...complete, occupancy: 'TENANTED', rentAgreements: [{ endDate, endedOn: null, policeVerified }],
})

describe('unit health', () => {
  it('calls a complete owner-occupied unit OK, ignoring case and spacing in names', () => {
    expect(unitHealth(complete, today)).toMatchObject({ occupancy: 'OWNER_OCCUPIED', dues: 'DUES_CLEAR', records: 'RECORDS_OK', warnings: [] })
  })
  it('flags missing owner and certificate as missing records', () => {
    const h = unitHealth({ ...complete, owners: [], certificates: [] }, today)
    expect(h.warnings.map((w) => w.code)).toEqual(expect.arrayContaining(['NO_OWNER', 'NO_CERTIFICATE']))
    expect(h.records).toBe('RECORDS_MISSING')
  })
  it('notices when the certificate names no longer match the owners', () => {
    expect(codes({ ...complete, owners: [{ name: 'Amit Shah', toDate: null }] })).toContain('CERTIFICATE_NAMES_DIFFER')
    // a past owner does not count
    expect(codes({ ...complete, owners: [...complete.owners, { name: 'Old Owner', toDate: '2020-01-01' }] })).not.toContain('CERTIFICATE_NAMES_DIFFER')
  })
  it('asks for chain agreement copies and a nomination', () => {
    expect(codes({ ...complete, chainAgreements: [{ sequence: 1, hasCopy: false }], nominations: [] })).toEqual(['CHAIN_COPY_MISSING', 'NO_NOMINATION'])
    expect(unitHealth({ ...complete, nominations: [] }, today).records).toBe('RECORDS_ATTENTION')
  })
  it('colours a tenanted unit by its rent agreement', () => {
    expect(unitHealth(tenanted('2027-01-01'), today)).toMatchObject({ occupancy: 'TENANTED', records: 'RECORDS_OK' })
    expect(codes(tenanted('2026-07-01'))).toEqual(['RENT_EXPIRING'])
    const expired = unitHealth(tenanted('2026-05-31'), today)
    expect(expired.occupancy).toBe('TENANT_AGREEMENT_EXPIRED')
    expect(expired.records).toBe('RECORDS_MISSING')
    expect(unitHealth({ ...complete, occupancy: 'TENANTED' }, today).warnings.map((w) => w.code)).toEqual(['NO_RENT_AGREEMENT'])
    expect(codes(tenanted('2027-01-01', false))).toEqual(['NO_POLICE_VERIFICATION'])
  })
  it('uses the latest agreement that has not ended early', () => {
    const u: UnitFacts = { ...complete, occupancy: 'TENANTED', rentAgreements: [
      { endDate: '2025-01-01', endedOn: null, policeVerified: true },
      { endDate: '2027-12-31', endedOn: '2026-01-01', policeVerified: true },
      { endDate: '2027-06-30', endedOn: null, policeVerified: true },
    ] }
    expect(unitHealth(u, today).occupancy).toBe('TENANTED')
  })
  it('shows dues brought forward', () => {
    expect(unitHealth({ ...complete, openingBalancePaise: 150000 }, today).dues).toBe('DUES_PENDING')
  })
})
