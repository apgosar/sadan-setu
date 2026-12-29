import { describe, expect, it } from 'vitest'
import { utcDay } from '@/lib/billing/periods'
import { hasBlanks, LETTER_KINDS, type LetterFacts } from '@/lib/office/letter-templates'
import { meetingWarnings, noticeBy, quorumNeeded } from '@/lib/office/meeting-rules'
import { clock } from '@/lib/office/meeting-pdf'
import { addMonths, deadlineStatus, nextOn, STANDARD_DEADLINES } from '@/lib/office/standard-deadlines'

const iso = (d: Date) => d.toISOString().slice(0, 10)

describe('deadlines', () => {
  it('adds months, keeping the last day of a month the last day', () => {
    expect(iso(addMonths(utcDay(2027, 0, 31), 6))).toBe('2027-07-31')
    expect(iso(addMonths(utcDay(2026, 8, 30), 5))).toBe('2027-02-28')
    expect(iso(addMonths(utcDay(2028, 1, 29), 12))).toBe('2029-02-28')
    expect(iso(addMonths(utcDay(2027, 0, 30), 1))).toBe('2027-02-28')
    expect(iso(addMonths(utcDay(2026, 4, 15), 12))).toBe('2027-05-15')
  })
  it('finds the next yearly date, today included', () => {
    expect(iso(nextOn({ day: 30, month: 9 }, utcDay(2026, 8, 30)))).toBe('2026-09-30')
    expect(iso(nextOn({ day: 30, month: 9 }, utcDay(2026, 9, 1)))).toBe('2027-09-30')
  })
  it('is overdue only from the day after', () => {
    const at = (d: Date) => deadlineStatus({ dueDate: utcDay(2026, 8, 30), remindDays: 30 }, d)
    expect([at(utcDay(2026, 7, 30)), at(utcDay(2026, 7, 31)), at(new Date('2026-09-30T18:00:00Z')), at(utcDay(2026, 9, 1))]).toEqual(['LATER', 'SOON', 'SOON', 'OVERDUE'])
  })
  it('has a usable standard list', () => {
    expect(new Set(STANDARD_DEADLINES.map((s) => s.key)).size).toBe(STANDARD_DEADLINES.length)
    for (const s of STANDARD_DEADLINES) expect(!!s.on !== !!s.ask, s.key).toBe(true)
  })
})

describe('meetings', () => {
  it('works out the quorum', () => {
    expect(quorumNeeded('AGM', 100)).toBe(20)
    expect(quorumNeeded('AGM', 20)).toBe(14)
    expect(quorumNeeded('REDEVELOPMENT', 100)).toBe(67)
    expect(quorumNeeded('COMMITTEE', 11)).toBe(6)
  })
  it('counts clear days, and stops warning once a meeting was adjourned', () => {
    const base = { kind: 'AGM', meetingDate: utcDay(2026, 8, 20), noticeDate: null as Date | null, status: 'PLANNED', membersTotal: 100, membersPresent: null as number | null, adjourned: false }
    expect(iso(noticeBy('AGM', base.meetingDate))).toBe('2026-09-05')
    expect(meetingWarnings({ ...base, noticeDate: utcDay(2026, 8, 5) })).toEqual([])
    expect(meetingWarnings({ ...base, noticeDate: utcDay(2026, 8, 6) })[0]).toMatch(/13 clear days; 14/)
    expect(meetingWarnings(base, utcDay(2026, 8, 1))[0]).toMatch(/Send the notice by/)
    expect(meetingWarnings(base, utcDay(2026, 8, 6))[0]).toMatch(/too late/)
    expect(meetingWarnings({ ...base, noticeDate: utcDay(2026, 8, 1), membersPresent: 12 })[0]).toMatch(/quorum is 20/)
    expect(meetingWarnings({ ...base, membersPresent: 12, adjourned: true })).toEqual([])
    expect(meetingWarnings({ ...base, kind: 'REDEVELOPMENT', noticeDate: utcDay(2026, 7, 1), membersPresent: 60, adjourned: true })[0]).toMatch(/quorum is 67/)
    expect(meetingWarnings({ ...base, meetingDate: utcDay(2026, 9, 5), noticeDate: utcDay(2026, 7, 1) })[0]).toMatch(/30 September/)
  })
  it('writes the time as people say it', () => expect(['00:05', '12:00', '18:30'].map(clock)).toEqual(['12:05 am', '12:00 pm', '6:30 pm']))
})

describe('letters', () => {
  const full: LetterFacts = {
    societyName: 'Shanti CHS', unit: 'A-101', building: 'A Wing', members: ['Asha Rao', 'Ravi Rao'], areaSqft: 650, balancePaise: 120_000, asOn: utcDay(2026, 3, 1), memberSince: utcDay(2010, 0, 5),
    tenant: { names: 'Neha Shah', from: utcDay(2026, 3, 1), to: utcDay(2027, 1, 28) }, nominees: [{ name: 'Tara Rao', relationship: 'Daughter', sharePercent: 100 }], parking: ['P-1'], certificateNo: '12',
  }
  it('fills every letter from the records, and marks what is missing', () => {
    for (const k of LETTER_KINDS.filter((x) => x.unit)) {
      const { subject, body } = k.text(full)
      expect(body, k.value).toMatch(/A-101/)
      expect(`${subject}${body}`, k.value).not.toMatch(/undefined|null|NaN/)
    }
    const kind = (v: string) => LETTER_KINDS.find((k) => k.value === v)!
    expect(kind('NOC_RENT').text(full).body).toMatch(/Neha Shah from 1st April 2026 to 28th February 2027/)
    expect(hasBlanks(kind('NOC_RENT').text(full).body)).toBe(false)
    expect(hasBlanks(kind('NOC_RENT').text({ ...full, tenant: null }).body)).toBe(true)
    expect(kind('DUES_NOTICE').text(full).body).toMatch(/₹1,200/)
  })
})
