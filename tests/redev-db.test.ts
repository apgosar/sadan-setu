import { beforeEach, expect, it } from 'vitest'
import { compareOffers, comparisonTable } from '@/lib/redev/compare'
import { compareUnits, createProposal, deleteProposal, loadOffers, ProposalSchema, updateProposal } from '@/lib/redev/proposals'
import { describeDb, resetDb, seedSociety } from './helpers/db'

// What the form sends: rupees and text, blanks as ""
const FORM = {
  developerName: 'Skyline', contactName: '', contactMobile: '+91 ', receivedOn: '2026-09-01', validUntil: '', status: 'RECEIVED',
  areaBasis: 'CARPET', extraAreaMode: 'PERCENT', extraAreaPercent: '30', extraAreaSqft: '', newAreaByConfiguration: null,
  rentPerSqft: '60', rentMonths: '36', rentEscalationPercent: '', corpusPerSqft: '2000', corpusOn: 'EXISTING', shifting: '25000',
  brokerageMonths: '1', hardship: '', commercialExtraAreaPercent: '', commercialRentPerSqft: '', commercialCorpusPerSqft: '',
  parkingPerUnit: '1', constructionMonths: '36', delayPenalty: '', bankGuarantee: '50000000', amenities: '', notes: '',
}

describeDb('redevelopment proposals', () => {
  beforeEach(resetDb)

  it('stores the form in paise, reads it back as terms, and compares two offers', async () => {
    const s = await seedSociety({ units: 2 })
    const actor = { societyId: s.society.id, userId: s.user.id }
    const a = await createProposal(s.db, actor, ProposalSchema.parse(FORM))
    expect(a).toMatchObject({ rentPerSqftPaise: 6000, corpusPerSqftPaise: 200000, shiftingPaise: 2500000, contactMobile: null, rentEscalationPercent: 0 })
    expect(a.bankGuaranteePaise).toBe(BigInt(5_000_000_000)) // ₹5 crore: more than an Int column holds
    const b = await createProposal(s.db, actor, ProposalSchema.parse({ ...FORM, developerName: 'Harbour', extraAreaMode: 'FIXED', extraAreaPercent: '', extraAreaSqft: '200' }))

    const offers = await loadOffers(s.db, [b.id, a.id])
    expect(offers.map((o) => o.developerName)).toEqual(['Harbour', 'Skyline']) // in the order asked for
    expect(offers[1].bankGuaranteePaise).toBe(5_000_000_000)
    const units = await compareUnits(s.db)
    const table = comparisonTable(compareOffers(offers, units, null), units, 'ALL', null)
    expect(table.unitCount).toBe(2)

    // Switching the mode clears what no longer applies
    await updateProposal(s.db, actor, b.id, ProposalSchema.parse({ ...FORM, developerName: 'Harbour', extraAreaMode: 'BY_CONFIGURATION', newAreaByConfiguration: { '2BHK': 900 } }))
    const changed = await s.db.redevProposal.findUniqueOrThrow({ where: { id: b.id } })
    expect(changed).toMatchObject({ extraAreaMode: 'BY_CONFIGURATION', extraAreaSqft: null, extraAreaPercent: null, newAreaByConfiguration: { '2BHK': 900 } })
  })

  it('asks for the extra area the chosen mode needs', () => {
    expect(ProposalSchema.safeParse({ ...FORM, extraAreaPercent: '' }).success).toBe(false)
    expect(ProposalSchema.safeParse({ ...FORM, extraAreaMode: 'BY_CONFIGURATION', newAreaByConfiguration: {} }).success).toBe(false)
    expect(ProposalSchema.safeParse({ ...FORM, validUntil: '2026-08-01' }).success).toBe(false)
  })

  it('keeps one society\'s proposals from another', async () => {
    const one = await seedSociety({ units: 1 })
    const two = await seedSociety({ units: 1 })
    const p = await createProposal(one.db, { societyId: one.society.id, userId: one.user.id }, ProposalSchema.parse(FORM))
    expect(await loadOffers(two.db, [p.id])).toEqual([])
    await expect(deleteProposal(two.db, { societyId: two.society.id, userId: two.user.id }, p.id)).rejects.toThrow(/not found/i)
    await deleteProposal(one.db, { societyId: one.society.id, userId: one.user.id }, p.id)
    expect(await one.db.redevProposal.count()).toBe(0)
  })
})
