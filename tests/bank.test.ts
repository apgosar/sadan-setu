import { describe, expect, it } from 'vitest'
import { bankDate, hasReference, likelyPayments, modeOf, parseStatement, referenceOf } from '@/lib/billing/bank'
import { qrPath } from '@/lib/billing/qr'
import { hasUnitNumber } from '@/lib/billing/reading'
import { isUpiId, upiLink, upiNote } from '@/lib/billing/upi'
import { buildLedger } from '@/lib/billing/ledger'
import { utcDay } from '@/lib/billing/periods'
import { parseCsv } from '@/lib/sheet'

describe('reading a bank statement', () => {
  it('finds the headings below the account details, and passes over totals', () => {
    const { lines, skipped } = parseStatement([
      ['Statement of account', '', ''], ['Account no', '123'], [],
      ['Date', 'Narration', 'Chq./Ref.No.', 'Value Dt', 'Withdrawal Amt.', 'Deposit Amt.', 'Closing Balance'],
      ['05/04/26', 'UPI-RAMESH PATIL-A 101', '0000412345678901', '05/04/26', '', '2,345.50', '1,00,000.00'],
      ['', 'MAINTENANCE APRIL', '', '', '', '', ''],
      ['06/04/26', 'ELECTRICITY BILL', '', '06/04/26', '18,450.00', '', '81,550.00'],
      ['07/04/26', 'BALANCE CHECK', '', '', '', '', ''],
      ['Total', '', '', '', '18,450.00', '2,345.50', ''],
    ])
    expect(lines).toEqual([
      { date: utcDay(2026, 3, 5), narration: 'UPI-RAMESH PATIL-A 101 MAINTENANCE APRIL', reference: '0000412345678901', amountPaise: 234_550 },
      { date: utcDay(2026, 3, 6), narration: 'ELECTRICITY BILL', reference: null, amountPaise: -1_845_000 },
    ])
    expect(skipped).toBe(1)
  })

  it('reads one amount column with Dr/Cr, beside it or in its own column', () => {
    expect(parseStatement([['Txn Date', 'Description', 'Amount', 'Dr/Cr'], ['05 Apr 2026', 'x', '100', 'CR'], ['05-Apr-26', 'y', '50', 'DR']]).lines.map((l) => l.amountPaise)).toEqual([10_000, -5_000])
    expect(parseStatement([['Date', 'Particulars', 'Amount'], ['2026-04-05', 'x', '1,000.00 Cr'], ['2026-04-05', 'y', '250.00 Dr']]).lines.map((l) => l.amountPaise)).toEqual([100_000, -25_000])
    expect(() => parseStatement([['Name', 'Flat'], ['a', 'b']])).toThrow(/headings/)
  })

  it('reads the ways banks write dates, day first', () => {
    for (const s of ['05/04/2026', '05-04-26', '5 Apr 2026', '05-Apr-26', '2026-04-05', '05/04/2026 14:33:10']) expect(bankDate(s)?.toISOString().slice(0, 10), s).toBe('2026-04-05')
    expect(bankDate('Total')).toBeNull()
    expect(bankDate('31/02/2026')).toBeNull()
  })

  it('reads quoted CSV cells', () => {
    expect(parseCsv('\uFEFFDate,Text\r\n1,"a, ""b"""\n')).toEqual([['Date', 'Text'], ['1', 'a, "b"']])
  })

  it('finds how it was paid, the reference and the unit in the text', () => {
    expect(modeOf('UPI/412345678901/PATIL')).toBe('UPI')
    expect(modeOf('NEFT CR-HDFC0000001-SHAH')).toBe('NEFT')
    expect(modeOf('CLG BY CHQ 123456')).toBe('CHEQUE')
    expect(referenceOf({ narration: 'UPI/412345678901/PATIL', reference: null })).toBe('412345678901')
    expect(referenceOf({ narration: 'x', reference: '0000412345678901' })).toBe('412345678901')
    expect(referenceOf({ narration: 'CTS CHQ 123456 SBI', reference: null })).toBe('123456')
    expect(hasReference({ narration: 'UPI/412345678901/PATIL', reference: null }, '412345678901')).toBe(true)
    expect(hasReference({ narration: 'UPI/9412345678901/PATIL', reference: null }, '412345678901')).toBe(false)
    expect(hasReference({ narration: 'x 12 y', reference: null }, '12')).toBe(false)
    expect(hasUnitNumber('UPI/PATIL/A 101 MAINT', 'A-101')).toBe(true)
    expect(hasUnitNumber('UPI/PATIL/A-1012', 'A-101')).toBe(false)
    expect(hasUnitNumber('PAID 101', '101')).toBe(false)
  })

  it('suggests payments of the same amount near the date only', () => {
    const p = (id: string, amountPaise: number, d: number, mode = 'CHEQUE') => ({ id, amountPaise, paidOn: utcDay(2026, 3, d), reference: null, mode })
    const found = likelyPayments({ date: utcDay(2026, 3, 12), amountPaise: 100 }, [p('ok', 100, 5), p('old', 100, 1), p('other', 101, 12), p('cash', 100, 12, 'CASH'), p('after', 100, 14)])
    expect(found.map((x) => x.id)).toEqual(['ok', 'after'])
  })
})

describe('UPI link and code', () => {
  it('carries the exact amount and who is paying', () => {
    expect(upiLink({ upiId: 'gchs@okaxis', name: 'Shanti Kunj CHS & Co', amountPaise: 234_550, note: upiNote('A-101', 'B/26-27/0001') }))
      .toBe('upi://pay?pa=gchs@okaxis&pn=Shanti%20Kunj%20CHS%20-%20Co&am=2345.50&cu=INR&tn=A-101%20B-26-27-0001')
    expect(upiLink({ upiId: null, name: 'x', amountPaise: 100, note: '' })).toBeNull()
    expect(upiLink({ upiId: 'a@upi', name: 'x', amountPaise: 0, note: '' })).toBeNull()
    expect(upiLink({ upiId: 'not an id', name: 'x', amountPaise: 100, note: '' })).toBeNull()
  })
  it('checks a UPI ID', () => {
    expect(['name.x@okicici', '98200-1@ybl'].every(isUpiId)).toBe(true)
    expect(['name', 'a@b@c', 'x@', 'me@mail.com'].some(isUpiId)).toBe(false)
  })
  it('draws a code with a quiet zone', () => {
    const qr = qrPath('upi://pay?pa=a@upi')
    expect(qr.size).toBeGreaterThan(28)
    expect(qr.path.startsWith('M4 4h1v1h-1z')).toBe(true)
  })
})

it('splits what is unpaid by age, adding up to the balance', () => {
  const bill = (id: string, m: number, charges: number) => ({ id, number: id, billDate: utcDay(2026, m, 1), dueDate: utcDay(2026, m, 15), chargesPaise: charges, interestPaise: 0 })
  const l = buildLedger({ openingPaise: 0, openingDate: null, bills: [bill('1', 0, 100), bill('2', 2, 200), bill('3', 3, 300), bill('4', 4, 400)], payments: [{ id: 'p', receiptNo: null, paidOn: utcDay(2026, 4, 2), amountPaise: 40 }], interest: { terms: [], capFrom: utcDay(2026, 5, 22) } }, utcDay(2026, 4, 5))
  expect(l.ageing).toEqual({ notDue: 400, upTo30: 300, upTo60: 200, upTo90: 0, over90: 60 })
  expect(Object.values(l.ageing).reduce((a, b) => a + b)).toBe(l.balancePaise)
})
