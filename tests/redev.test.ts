import { describe, expect, it } from 'vitest'
import { bestOf, compareOffers, comparisonTable, summarise, totalRent, unitOutcome, type CompareUnit, type OfferTerms } from '@/lib/redev/compare'

const offer = (over: Partial<OfferTerms> = {}): OfferTerms => ({
  id: 'o1', developerName: 'Builder', areaBasis: 'CARPET', extraAreaMode: 'PERCENT', extraAreaPercent: 30, extraAreaSqft: null,
  newAreaByConfiguration: null, rentPerSqftPaise: 6000, rentMonths: 36, rentEscalationPercent: 0, corpusPerSqftPaise: 200000,
  corpusOn: 'EXISTING', shiftingPaise: 2500000, brokerageMonths: 1, hardshipPaise: 0, commercialExtraAreaPercent: null,
  commercialRentPerSqftPaise: null, commercialCorpusPerSqftPaise: null, parkingPerUnit: 1, constructionMonths: 36,
  delayPenaltyPaise: null, bankGuaranteePaise: null, validUntil: null, amenities: null, ...over,
})
const flat = (over: Partial<CompareUnit> = {}): CompareUnit => ({
  id: 'u1', label: 'A-101', category: 'FLAT', configuration: '2BHK', carpetAreaSqft: 500, builtupAreaSqft: 600, agreementAreaSqft: null, ...over,
})

describe('redevelopment: one unit under one offer', () => {
  it('adds the extra area, rent, corpus, shifting both ways and brokerage', () => {
    const o = unitOutcome(offer(), flat(), null)
    expect(o.existingSqft).toBe(500)
    expect(o.extraSqft).toBe(150)
    expect(o.newSqft).toBe(650)
    expect(o.monthlyRentPaise).toBe(500 * 6000) // ₹60 a sq ft → ₹30,000 a month
    expect(o.rentPaise).toBe(500 * 6000 * 36)
    expect(o.corpusPaise).toBe(500 * 200000) // ₹2,000 a sq ft
    expect(o.shiftingPaise).toBe(5000000) // ₹25,000 each way
    expect(o.brokeragePaise).toBe(3000000) // one month of rent
    expect(o.totalPaise).toBe(o.cashPaise) // no market rate: the extra area is not valued
  })

  it('values the extra area at the market rate and can use the new area for the corpus', () => {
    const o = unitOutcome(offer({ corpusOn: 'NEW' }), flat(), 2000000) // ₹20,000 a sq ft
    expect(o.extraValuePaise).toBe(150 * 2000000)
    expect(o.corpusPaise).toBe(650 * 200000)
    expect(o.totalPaise).toBe(o.cashPaise + 150 * 2000000)
  })

  it('raises the rent once a year by the escalation', () => {
    expect(totalRent(100000, 30, 10)).toBe(100000 * 12 + 110000 * 12 + 121000 * 6)
    expect(totalRent(100000, 0, 10)).toBe(0)
  })

  it('works on the area basis the offer names', () => {
    expect(unitOutcome(offer({ areaBasis: 'BUILTUP' }), flat(), null).existingSqft).toBe(600)
    expect(unitOutcome(offer({ areaBasis: 'AGREEMENT' }), flat(), null).existingSqft).toBe(500) // falls back to carpet
  })

  it('gives the new area by configuration, a fixed extra, and says when a configuration is not offered', () => {
    const byConfig = offer({ extraAreaMode: 'BY_CONFIGURATION', newAreaByConfiguration: { '2BHK': 700, '*': 450 } })
    expect(unitOutcome(byConfig, flat(), null).extraSqft).toBe(200)
    expect(unitOutcome(byConfig, flat({ configuration: '1BHK' }), null).newSqft).toBe(450) // less than today: shown as -50
    expect(unitOutcome(offer({ extraAreaMode: 'BY_CONFIGURATION', newAreaByConfiguration: { '3BHK': 900 } }), flat(), null).problem).toMatch(/2BHK/)
    expect(unitOutcome(offer({ extraAreaMode: 'FIXED', extraAreaSqft: 120 }), flat(), null).newSqft).toBe(620)
  })

  it('uses the commercial terms for shops and offices', () => {
    const o = unitOutcome(offer({ commercialExtraAreaPercent: 10, commercialRentPerSqftPaise: 10000 }), flat({ category: 'SHOP' }), null)
    expect(o.extraSqft).toBe(50)
    expect(o.monthlyRentPaise).toBe(500 * 10000)
    expect(o.corpusPaise).toBe(500 * 200000) // no commercial corpus given: same as flats
  })

  it('leaves out a unit with no area recorded and says why', () => {
    const o = unitOutcome(offer(), flat({ carpetAreaSqft: null }), null)
    expect(o.problem).toMatch(/carpet area/)
    expect(summarise([o, unitOutcome(offer(), flat({ id: 'u2' }), null)]).counted).toBe(1)
  })
})

describe('redevelopment: comparing offers', () => {
  const units = [flat(), flat({ id: 'u2', label: 'A-G1', category: 'SHOP', carpetAreaSqft: 300 })]

  it('marks the best value in each ranked row, and none when they are equal', () => {
    expect([...bestOf([3, 5, 5], 'max')]).toEqual([1, 2])
    expect([...bestOf([36, 30], 'min')]).toEqual([1])
    expect(bestOf([4, 4], 'max').size).toBe(0)
    expect(bestOf(['a', 'b'], 'max').size).toBe(0)
  })

  it('builds the table for a group of units, with the market-rate rows only when a rate is set', () => {
    const comparison = compareOffers([offer(), offer({ id: 'o2', extraAreaPercent: 40, rentPerSqftPaise: 5000 })], units, null)
    const all = comparisonTable(comparison, units, 'ALL', null)
    expect(all.unitCount).toBe(2)
    expect(all.rows.some((r) => r.row.label === 'Total benefit')).toBe(false)
    const extra = all.rows.find((r) => r.row.label === 'Extra area' && r.row.format === 'percent')!
    expect([...extra.best]).toEqual([1])
    const shops = comparisonTable(comparison, units, 'COMMERCIAL', 2000000)
    expect(shops.unitCount).toBe(1)
    expect(shops.summaries[0].existingSqft).toBe(300)
    expect(shops.rows.some((r) => r.row.label === 'Total benefit')).toBe(true)
  })
})
