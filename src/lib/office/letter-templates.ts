import { formatDateLong, formatPaise } from '@/lib/format'

/**
 * The letters a society writes, filled in from the unit's records. What is not on record is left as a blank line to
 * fill in; the text can be changed before the letter is issued. Pure and client-safe.
 */
const BLANK = '__________'

export interface LetterFacts {
  societyName: string
  unit: string
  building: string
  members: string[]
  areaSqft: number | null
  balancePaise: number
  asOn: Date
  memberSince: Date | null
  tenant: { names: string; from: Date; to: Date } | null
  nominees: { name: string; relationship: string | null; sharePercent: number | null }[]
  parking: string[]
  certificateNo: string | null
}

export interface LetterKind {
  value: string
  label: string
  about: string
  /** Needs a unit to be written about */
  unit: boolean
  /** Refused while the unit owes money */
  onlyWhenPaid?: boolean
  text: (f: LetterFacts) => { toName: string; subject: string; body: string }
}

const lines = (...parts: (string | false | null)[]) => parts.filter(Boolean).join('\n\n')
const names = (f: LetterFacts) => f.members.join(' and ') || BLANK
const date = (d: Date | null) => (d ? formatDateLong(d) : BLANK)
const flat = (f: LetterFacts) => `Unit No. ${f.unit}, ${f.building}, ${f.societyName}`
const TO_ALL = 'To whom it may concern'

export const LETTER_KINDS: readonly LetterKind[] = [
  {
    value: 'NO_DUES', label: 'No-dues certificate', about: 'The unit owes the society nothing', unit: true, onlyWhenPaid: true,
    text: (f) => ({ toName: TO_ALL, subject: `No-dues certificate for Unit No. ${f.unit}`, body: lines(
      `This is to certify that ${names(f)}, member(s) of our society holding ${flat(f)}, have paid all maintenance charges and other dues of the society billed up to ${date(f.asOn)}, and nothing is outstanding on our records as of that date.`,
      'This certificate is given at the request of the member(s).') }),
  },
  {
    value: 'NOC_RENT', label: 'NOC for giving on rent', about: 'Leave and licence of the unit', unit: true,
    text: (f) => ({ toName: names(f), subject: `No objection to giving Unit No. ${f.unit} on leave and licence`, body: lines(
      `With reference to your request, the society has no objection to your giving ${flat(f)} on leave and licence to ${f.tenant?.names ?? BLANK} from ${date(f.tenant?.from ?? null)} to ${date(f.tenant?.to ?? null)}, subject to the following:`,
      '1. A copy of the registered leave and licence agreement and the proof of police verification are given to the society within 15 days.\n2. The licensee follows the bye-laws and rules of the society.\n3. Non-occupancy charges are paid as billed, and the member remains responsible for all dues of the unit.\n4. The unit is used only for the purpose it is permitted for.') }),
  },
  {
    value: 'NOC_LOAN', label: 'NOC for a bank loan', about: 'Mortgage of the unit to a bank', unit: true,
    text: (f) => ({ toName: `The Manager\n${BLANK}`, subject: `No objection to a loan against Unit No. ${f.unit}`, body: lines(
      `We confirm that ${names(f)} ${f.members.length > 1 ? 'are members' : 'is a member'} of our society, holding ${flat(f)}${f.areaSqft ? `, having a carpet area of ${f.areaSqft} sq ft` : ''}${f.certificateNo ? `, under share certificate no. ${f.certificateNo}` : ''}.`,
      'The society has no objection to the member(s) mortgaging the unit to you as security for a loan. On receiving your written intimation, the society will note your charge in its records.',
      'The society\'s own charge for its dues on the unit under the Maharashtra Co-operative Societies Act, 1960 is not affected by this letter.') }),
  },
  {
    value: 'NOC_SALE', label: 'NOC for sale', about: 'When the buyer or the bank asks for one', unit: true,
    text: (f) => ({ toName: names(f), subject: `No objection to the transfer of Unit No. ${f.unit}`, body: lines(
      `With reference to your notice of intention to transfer ${flat(f)}${f.certificateNo ? ` and the shares under certificate no. ${f.certificateNo}` : ''} to ${BLANK}, the society has no objection to the transfer.`,
      'The transfer of membership will be put before the managing committee on receiving the transfer application in the prescribed form, the registered agreement, the original share certificate, and payment of the transfer fee, the premium as per the bye-laws and all dues of the unit.') }),
  },
  {
    value: 'RESIDENCE', label: 'Residence letter', about: 'For a passport, a bank, a school or an address proof', unit: true,
    text: (f) => ({ toName: TO_ALL, subject: 'Residence of a member', body: lines(
      `This is to certify that ${names(f)} ${f.members.length > 1 ? 'are members' : 'is a member'} of our society and reside${f.members.length > 1 ? '' : 's'} at ${flat(f)}${f.memberSince ? `, held since ${date(f.memberSince)}` : ''}.`,
      'This letter is given at the request of the member(s), from the records of the society.') }),
  },
  {
    value: 'NOC_UTILITY', label: 'NOC for a gas, electricity or internet connection', about: 'New or changed connection', unit: true,
    text: (f) => ({ toName: names(f), subject: `No objection to a new connection at Unit No. ${f.unit}`, body: `The society has no objection to a new ${BLANK} connection at ${flat(f)}. The work must not damage the building or its common services, and any damage is to be made good at the member's cost.` }),
  },
  {
    value: 'RENOVATION', label: 'Permission for interior work', about: 'Repairs and renovation inside the unit', unit: true,
    text: (f) => ({ toName: names(f), subject: `Interior work at Unit No. ${f.unit}`, body: lines(
      `The society permits interior work at ${flat(f)} from ${BLANK} to ${BLANK}, on these conditions:`,
      '1. No beam, column, slab or load-bearing wall is touched, and no change needing municipal approval is made without it.\n2. Waterproofing is done wherever bathroom or kitchen flooring is removed.\n3. Work is done only between ________ and ________, and not on Sundays and public holidays.\n4. Debris is removed by the member and never kept in the common areas.\n5. Damage to the building or to any other unit is made good at the member\'s cost.') }),
  },
  {
    value: 'NOMINATION_ACK', label: 'Nomination acknowledgement', about: 'The member\'s nomination has been recorded', unit: true,
    text: (f) => ({ toName: names(f), subject: `Nomination for Unit No. ${f.unit}`, body: lines(
      `We have received and recorded your nomination for the shares and interest in ${flat(f)}${f.certificateNo ? ` under share certificate no. ${f.certificateNo}` : ''}, in favour of:`,
      f.nominees.length ? f.nominees.map((n, i) => `${i + 1}. ${n.name}${n.relationship ? ` (${n.relationship})` : ''}${n.sharePercent ? `, ${n.sharePercent}%` : ''}`).join('\n') : BLANK,
      'Please tell the society in writing when you want to change or cancel it.') }),
  },
  {
    value: 'PARKING', label: 'Parking allotment letter', about: 'The slot given to the unit', unit: true,
    text: (f) => ({ toName: names(f), subject: `Parking allotted to Unit No. ${f.unit}`, body: lines(
      `Parking slot ${f.parking.join(', ') || BLANK} is allotted to ${flat(f)} for the member's own vehicle.`,
      'The slot belongs to the society. It cannot be sold, rented or given to anyone else, no structure may be put up on it, and the allotment follows the bye-laws and the resolutions of the general body. Parking charges are payable as billed.') }),
  },
  {
    value: 'DUES_NOTICE', label: 'Notice to pay dues', about: 'Before going to the Registrar for recovery', unit: true,
    text: (f) => ({ toName: names(f), subject: `Notice to pay society dues for Unit No. ${f.unit}`, body: lines(
      `Our records show ${f.balancePaise > 0 ? formatPaise(f.balancePaise) : BLANK} outstanding as on ${date(f.asOn)} for ${flat(f)}, besides interest from then on. A statement of the account is enclosed.`,
      'Please pay the full amount within 15 days of this notice. If you have already paid, or do not agree with the amount, write to the society within the same time with the details.',
      'If the dues are not paid, the society will apply to the Registrar for a recovery certificate under section 154B-29 of the Maharashtra Co-operative Societies Act, 1960, at your cost and without further notice.') }),
  },
  {
    value: 'GENERAL', label: 'Other letter', about: 'Write your own', unit: false,
    text: (f) => ({ toName: f.unit ? names(f) : '', subject: '', body: '' }),
  },
]

export const letterKind = (value: string) => LETTER_KINDS.find((k) => k.value === value)
export const letterKindLabel = (value: string) => letterKind(value)?.label ?? value
/** A letter with a blank still to fill in */
export const hasBlanks = (...texts: string[]) => texts.some((t) => /_{5,}/.test(t))
