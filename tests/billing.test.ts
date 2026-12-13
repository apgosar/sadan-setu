import { describe, expect, it } from 'vitest'
import { computeLines, HeadSchema, type BillableUnit, type Head } from '@/lib/billing/heads'
import { buildLedger, daysOverdue } from '@/lib/billing/ledger'
import { financialYear, nextPeriod, periodFor, utcDay } from '@/lib/billing/periods'

const head = (h: Partial<Head> & Pick<Head, 'id' | 'method'>): Head => ({
  name: h.id, ratePaise: null, areaBasis: null, rates: null, percent: null, baseHeadIds: [], categories: [], onlyTenanted: false, sequence: 0, isActive: true, ...h,
})
const flat: BillableUnit = { category: 'FLAT', configuration: '2BHK', occupancy: 'OWNER_OCCUPIED', carpetAreaSqft: 650, builtupAreaSqft: 780, agreementAreaSqft: null, parkingSlots: 1 }

describe('billing periods', () => {
  it('follows the financial year for quarters and halves', () => {
    expect(periodFor('MONTHLY', utcDay(2026, 4, 17))).toMatchObject({ start: utcDay(2026, 4, 1), end: utcDay(2026, 4, 31), label: 'May 2026' })
    expect(periodFor('QUARTERLY', utcDay(2026, 4, 17))).toMatchObject({ start: utcDay(2026, 3, 1), end: utcDay(2026, 5, 30), label: 'Apr–Jun 2026' })
    expect(periodFor('QUARTERLY', utcDay(2027, 1, 2))).toMatchObject({ start: utcDay(2027, 0, 1), end: utcDay(2027, 2, 31), label: 'Jan–Mar 2027' })
    expect(periodFor('HALF_YEARLY', utcDay(2027, 1, 2))).toMatchObject({ start: utcDay(2026, 9, 1), end: utcDay(2027, 2, 31), label: 'Oct 2026–Mar 2027' })
    expect(nextPeriod('QUARTERLY', { end: utcDay(2026, 5, 30) }).label).toBe('Jul–Sep 2026')
    expect(nextPeriod('MONTHLY', { end: utcDay(2026, 11, 31) }).label).toBe('January 2027')
  })

  it('numbers bills by financial year', () => {
    expect(financialYear(utcDay(2026, 3, 1))).toBe('26-27')
    expect(financialYear(utcDay(2027, 2, 31))).toBe('26-27')
    expect(financialYear(utcDay(2099, 6, 1))).toBe('99-00')
  })
})

describe('bill heads', () => {
  const heads: Head[] = [
    head({ id: 'svc', name: 'Service charges', method: 'PER_SQFT', ratePaise: 350, areaBasis: 'CARPET', sequence: 1 }),
    head({ id: 'sink', name: 'Sinking fund', method: 'FIXED', ratePaise: 25_000, sequence: 2 }),
    head({ id: 'water', name: 'Water', method: 'BY_CONFIGURATION', rates: { '1BHK': 30_000, '2BHK': 45_000 }, sequence: 3 }),
    head({ id: 'shop', name: 'Shop charges', method: 'BY_CATEGORY', rates: { SHOP: 100_000 }, sequence: 4 }),
    head({ id: 'park', name: 'Parking', method: 'PER_PARKING_SLOT', ratePaise: 50_000, sequence: 5 }),
    head({ id: 'noc', name: 'Non-occupancy charges', method: 'PERCENT_OF_HEADS', percent: 10, baseHeadIds: ['svc'], onlyTenanted: true, sequence: 6 }),
    head({ id: 'misc', name: 'Other', method: 'MANUAL', sequence: 7 }),
  ]

  it('works out each method for a quarter, leaving out heads that do not apply', () => {
    const { lines, problems } = computeLines(heads, flat, 3)
    expect(problems).toEqual([])
    expect(lines.map((l) => [l.name, l.amountPaise])).toEqual([
      ['Service charges', 682_500], // 650 × ₹3.50 × 3
      ['Sinking fund', 75_000],
      ['Water', 135_000],
      ['Parking', 150_000],
    ])
    expect(lines[0].basis).toBe('650 sq ft × ₹3.5 × 3 months')
  })

  it('charges non-occupancy only on a unit given on rent, as a percentage of the chosen heads', () => {
    const { lines } = computeLines(heads, { ...flat, occupancy: 'TENANTED' }, 1)
    expect(lines.find((l) => l.headId === 'noc')).toMatchObject({ amountPaise: 22_800 }) // 10% of ₹2,275 = ₹227.50 → ₹228
    expect(computeLines(heads, { ...flat, occupancy: 'TENANTED' }, 1, false).lines.find((l) => l.headId === 'noc')?.amountPaise).toBe(22_750)
  })

  it('says when a unit has no area for a per sq ft head, and honours unit types', () => {
    const shop: BillableUnit = { ...flat, category: 'SHOP', configuration: '', carpetAreaSqft: null, parkingSlots: 0 }
    const limited = heads.map((h) => (h.id === 'sink' ? { ...h, categories: ['FLAT'] } : h))
    const { lines, problems } = computeLines(limited, shop, 1)
    expect(problems).toEqual(['Service charges: no area recorded'])
    expect(lines.map((l) => l.headId)).toEqual(['shop'])
  })

  it('validates the form: rates in rupees become paise, and each method needs its own inputs', () => {
    expect(HeadSchema.parse({ name: 'Service', method: 'PER_SQFT', rate: '3.5' })).toMatchObject({ ratePaise: 350, areaBasis: 'CARPET', rates: null })
    expect(HeadSchema.safeParse({ name: 'NOC', method: 'PERCENT_OF_HEADS', percent: 10 }).error?.issues[0].message).toBe('Choose the heads it is a percentage of')
    expect(HeadSchema.safeParse({ name: 'Water', method: 'BY_CONFIGURATION', rates: {} }).error?.issues[0].message).toBe('Enter at least one amount')
  })
})

describe('unit ledger', () => {
  const base = { openingPaise: 0, openingDate: null, bills: [], payments: [], ratePercent: 21, graceDays: 0 }
  const bill = (id: string, billDate: Date, dueDate: Date, chargesPaise: number, interestPaise = 0) => ({ id, number: id, billDate, dueDate, chargesPaise, interestPaise })
  const pay = (id: string, paidOn: Date, amountPaise: number) => ({ id, receiptNo: id, paidOn, amountPaise })

  it('runs the balance through bills and payments', () => {
    const l = buildLedger({ ...base, openingPaise: 100_000, openingDate: utcDay(2026, 3, 1), bills: [bill('B1', utcDay(2026, 3, 1), utcDay(2026, 3, 15), 300_000)], payments: [pay('R1', utcDay(2026, 3, 10), 400_000)] }, utcDay(2026, 3, 30))
    expect(l.entries.map((e) => [e.kind, e.balancePaise])).toEqual([['OPENING', 100_000], ['BILL', 400_000], ['PAYMENT', 0]])
    // The dues brought forward were already late, so they earned interest until paid: 1,000 × 0.21 × 9 / 365 = ₹5.18
    expect(l).toMatchObject({ balancePaise: 0, overduePaise: 0, unbilledInterestPaise: 518, lastPayment: { amountPaise: 400_000 } })
  })

  it('charges simple interest from the due date on what is left unpaid, never on interest', () => {
    // ₹3,650 due on 1 May, unpaid for 100 days at 21%: 3,650 × 0.21 × 100 / 365 = ₹210
    const l = buildLedger({ ...base, bills: [bill('B1', utcDay(2026, 3, 15), utcDay(2026, 4, 1), 365_000)] }, utcDay(2026, 7, 9))
    expect(l.unbilledInterestPaise).toBe(21_000)
    expect(l.overduePaise).toBe(365_000)
    expect(daysOverdue(l, utcDay(2026, 7, 9))).toBe(100)
    // Once billed, the same interest is not charged again, and the billed interest earns none
    const next = buildLedger({ ...base, bills: [bill('B1', utcDay(2026, 3, 15), utcDay(2026, 4, 1), 365_000), bill('B2', utcDay(2026, 7, 9), utcDay(2026, 7, 24), 0, 21_000)] }, utcDay(2026, 7, 9))
    expect(next.unbilledInterestPaise).toBe(0)
  })

  it('waits for the grace days, and stops when the dues are paid', () => {
    const bills = [bill('B1', utcDay(2026, 3, 15), utcDay(2026, 4, 1), 365_000)]
    expect(buildLedger({ ...base, graceDays: 15, bills }, utcDay(2026, 4, 16)).accruedInterest).toBe(0)
    // Paid 10 days late: 3,650 × 0.21 × 10 / 365 = ₹21, and nothing more after that
    const paid = buildLedger({ ...base, bills, payments: [pay('R1', utcDay(2026, 4, 11), 365_000)] }, utcDay(2026, 11, 31))
    expect(paid.unbilledInterestPaise).toBe(2_100)
    expect(paid.overduePaise).toBe(0)
  })

  it('settles billed interest first, then the oldest charges, and keeps any extra as an advance', () => {
    const bills = [bill('B1', utcDay(2026, 3, 1), utcDay(2026, 3, 15), 100_000), bill('B2', utcDay(2026, 4, 1), utcDay(2026, 4, 15), 100_000, 5_000)]
    const l = buildLedger({ ...base, ratePercent: 0, bills, payments: [pay('R1', utcDay(2026, 4, 20), 105_000)] }, utcDay(2026, 4, 30))
    expect(l.balancePaise).toBe(100_000)
    expect(l.oldestUnpaidDue).toEqual(utcDay(2026, 4, 15)) // B1 and the interest are paid; B2 is left
    const ahead = buildLedger({ ...base, ratePercent: 0, bills: bills.slice(0, 1), payments: [pay('R1', utcDay(2026, 3, 5), 150_000)] }, utcDay(2026, 4, 30))
    expect(ahead.balancePaise).toBe(-50_000)
    const used = buildLedger({ ...base, ratePercent: 0, bills, payments: [pay('R1', utcDay(2026, 3, 5), 150_000)] }, utcDay(2026, 4, 30))
    expect(used).toMatchObject({ balancePaise: 55_000, overduePaise: 55_000 })
  })

  it('counts nothing after the date asked for', () => {
    const l = buildLedger({ ...base, bills: [bill('B1', utcDay(2026, 5, 1), utcDay(2026, 5, 15), 100_000)] }, utcDay(2026, 4, 1))
    expect(l).toMatchObject({ balancePaise: 0, entries: [] })
  })
})
