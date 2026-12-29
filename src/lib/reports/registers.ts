import type { SocietyDb } from '@/lib/db'
import { addDays, isoDay } from '@/lib/billing/periods'
import { meetingKind } from '@/lib/office/meeting-rules'
import { letterKindLabel } from '@/lib/office/letter-templates'
import { formatPhone } from '@/lib/phone'
import { CERTIFICATE_STATUS, LETTER_STATUS, RENT_STATUS, RESOLUTION_RESULT, categoryLabel, parkingKindLabel, rentStatus, transferReasonLabel, vehicleKindLabel } from '@/lib/status'
import { unitsInOrder } from './dues'
import type { ReportContext, ReportDef } from './registry'
import type { ReportColumn, ReportRow } from './table'

/** The society's registers, made from the unit records, so there is nothing separate to keep up to date. */

const GROUP = 'Registers'
const day = (d: Date | null) => (d ? isoDay(d) : null)
const col = (key: string, label: string, format?: ReportColumn['format'], total?: boolean): ReportColumn => ({ key, label, format, total })

/** Rows in the order of the building */
async function inUnitOrder<T extends { unitId: string }>(db: SocietyDb, rows: T[]) {
  const units = await unitsInOrder(db)
  const place = new Map(units.map((u, i) => [u.id, i]))
  const number = new Map(units.map((u) => [u.id, u.unitNumber]))
  return [...rows].sort((a, b) => (place.get(a.unitId) ?? 1e9) - (place.get(b.unitId) ?? 1e9)).map((r) => ({ ...r, unitNumber: number.get(r.unitId) ?? '' }))
}

async function membersRegister({ db }: ReportContext) {
  const [owners, certificates, nominations] = await Promise.all([
    db.ownership.findMany({ orderBy: [{ toDate: { sort: 'asc', nulls: 'first' } }, { holderOrder: 'asc' }] }),
    db.shareCertificate.findMany({ where: { status: 'CURRENT' }, select: { unitId: true, certificateNo: true, sharesCount: true } }),
    db.nomination.findMany({ select: { unitId: true, nomineeName: true } }),
  ])
  const rows = await inUnitOrder(db, owners)
  return {
    columns: [col('unit', 'Unit'), col('name', 'Member'), col('order', 'Name order', 'number'), col('share', 'Share %', 'number'), col('mobile', 'Mobile'), col('from', 'Member since', 'date'), col('certificate', 'Certificate'), col('shares', 'Shares', 'number'), col('nominee', 'Nominee'), col('to', 'Ceased on', 'date')],
    rows: rows.map((o): ReportRow => {
      const current = !o.toDate
      const cert = current ? certificates.find((c) => c.unitId === o.unitId) : undefined
      return { href: `/units/${o.unitId}`, cells: {
        unit: o.unitNumber, name: o.name, order: o.holderOrder, share: o.sharePercent, mobile: o.mobile ? formatPhone(o.mobile) : null, from: day(o.fromDate), certificate: cert?.certificateNo ?? null, shares: o.holderOrder === 1 ? cert?.sharesCount ?? null : null,
        nominee: current && o.holderOrder === 1 ? nominations.filter((n) => n.unitId === o.unitId).map((n) => n.nomineeName).join(', ') : null, to: day(o.toDate),
      } }
    }),
    notes: ['Past members stay in the register with the date they ceased. This has the particulars of Form I; print the statutory form if the auditor asks for its exact layout.'],
    empty: 'No members recorded yet',
  }
}

async function memberList({ db }: ReportContext) {
  const units = (await unitsInOrder(db)).filter((u) => u.isActive)
  const owners = await db.ownership.findMany({ where: { toDate: null }, orderBy: { holderOrder: 'asc' }, select: { unitId: true, name: true } })
  return {
    columns: [col('no', 'No.', 'number'), col('unit', 'Unit'), col('building', 'Building'), col('name', 'Member'), col('joint', 'Joint and associate members')],
    rows: units.flatMap((u) => {
      const [first, ...others] = owners.filter((o) => o.unitId === u.id)
      return first ? [{ u, first, others }] : []
    }).map(({ u, first, others }, i): ReportRow => ({ href: `/units/${u.id}`, cells: { no: i + 1, unit: u.unitNumber, building: u.building, name: first.name, joint: others.map((o) => o.name).join(', ') } })),
    notes: ['Present members only, one line a unit (the particulars of Form J). Units without a recorded owner are left out.'],
    empty: 'No members recorded yet',
  }
}

async function shares({ db }: ReportContext) {
  const rows = await db.shareCertificate.findMany({ include: { unit: { select: { unitNumber: true } } } })
  rows.sort((a, b) => a.certificateNo.localeCompare(b.certificateNo, undefined, { numeric: true }))
  return {
    columns: [col('no', 'Certificate'), col('unit', 'Unit'), col('names', 'In the name of'), col('from', 'Shares from', 'number'), col('to', 'Shares to', 'number'), col('count', 'Shares', 'number', true), col('issued', 'Issued on', 'date'), col('changed', 'Names changed on', 'date'), col('status', 'Status')],
    rows: rows.map((c): ReportRow => ({ href: `/units/${c.unitId}`, cells: {
      no: c.certificateNo, unit: c.unit.unitNumber, names: c.holderNames.join(', '), from: c.distinctiveFrom, to: c.distinctiveTo, count: c.status === 'CURRENT' ? c.sharesCount : null, issued: day(c.issuedOn), changed: day(c.lastUpdatedOn), status: CERTIFICATE_STATUS[c.status]?.label ?? c.status,
    } })),
    notes: ['Shares are counted for current certificates only.'], empty: 'No share certificates recorded yet',
  }
}

async function transfers(ctx: ReportContext) {
  const rows = await ctx.db.shareTransfer.findMany({ where: { transferDate: { gte: ctx.from, lt: addDays(ctx.to, 1) } }, orderBy: { transferDate: 'asc' }, include: { certificate: { select: { certificateNo: true, unitId: true, unit: { select: { unitNumber: true } } } } } })
  return {
    columns: [col('date', 'Date', 'date'), col('no', 'Certificate'), col('unit', 'Unit'), col('from', 'From'), col('to', 'To'), col('reason', 'Reason'), col('resolution', 'Resolution on', 'date'), col('premium', 'Premium', 'money', true)],
    rows: rows.map((t): ReportRow => ({ href: `/units/${t.certificate.unitId}`, cells: { date: day(t.transferDate), no: t.certificate.certificateNo, unit: t.certificate.unit.unitNumber, from: t.fromNames.join(', '), to: t.toNames.join(', '), reason: transferReasonLabel(t.reason), resolution: day(t.resolutionDate), premium: t.transferPremiumPaise || null } })),
    empty: 'No transfers in these dates',
  }
}

async function nominations({ db }: ReportContext) {
  const rows = await inUnitOrder(db, await db.nomination.findMany({ orderBy: { createdAt: 'asc' }, include: { unit: { select: { owners: { where: { toDate: null }, orderBy: { holderOrder: 'asc' }, select: { name: true } } } } } }))
  return {
    columns: [col('unit', 'Unit'), col('member', 'Member'), col('nominee', 'Nominee'), col('relation', 'Relationship'), col('share', 'Share %', 'number'), col('made', 'Nominated on', 'date'), col('recorded', 'Recorded on', 'date')],
    rows: rows.map((n): ReportRow => ({ href: `/units/${n.unitId}`, cells: { unit: n.unitNumber, member: n.unit.owners.map((o) => o.name).join(', '), nominee: n.nomineeName, relation: n.relationship, share: n.sharePercent, made: day(n.nominatedOn), recorded: day(n.recordedOn) } })),
    empty: 'No nominations recorded yet',
  }
}

async function tenants({ db }: ReportContext) {
  const rows = await inUnitOrder(db, await db.rentAgreement.findMany({ orderBy: { startDate: 'desc' } }))
  return {
    columns: [col('unit', 'Unit'), col('tenant', 'Tenant'), col('mobile', 'Mobile'), col('from', 'From', 'date'), col('to', 'To', 'date'), col('registration', 'Registration no.'), col('police', 'Police verified'), col('noc', 'NOC given on', 'date'), col('status', 'Status')],
    rows: rows.map((r): ReportRow => ({ href: `/units/${r.unitId}`, cells: { unit: r.unitNumber, tenant: r.tenantNames, mobile: r.tenantMobile ? formatPhone(r.tenantMobile) : null, from: day(r.startDate), to: day(r.endedOn ?? r.endDate), registration: r.registrationNo, police: r.policeVerified ? 'Yes' : 'No', noc: day(r.nocIssuedOn), status: RENT_STATUS[rentStatus(r)].label } })),
    empty: 'No rent agreements recorded yet',
  }
}

async function parking({ db }: ReportContext) {
  const slots = await db.parkingSlot.findMany({ include: { allotments: { where: { toDate: null }, take: 1, include: { unit: { select: { id: true, unitNumber: true, owners: { where: { toDate: null }, orderBy: { holderOrder: 'asc' }, select: { name: true } } } } } } } })
  slots.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
  return {
    columns: [col('slot', 'Slot'), col('where', 'Where'), col('kind', 'For'), col('unit', 'Allotted to'), col('member', 'Member'), col('since', 'Since', 'date'), col('charged', 'Charged')],
    rows: slots.map((s): ReportRow => {
      const a = s.allotments[0]
      return { cells: { slot: s.code, where: s.location, kind: parkingKindLabel(s.kind), unit: a?.unit.unitNumber ?? 'Not allotted', member: a?.unit.owners.map((o) => o.name).join(', ') ?? null, since: day(a?.fromDate ?? null), charged: a ? (a.chargeable ? 'Yes' : 'No') : null } }
    }),
    empty: 'No parking slots recorded yet',
  }
}

async function vehicles({ db }: ReportContext) {
  const rows = await inUnitOrder(db, await db.vehicle.findMany({ where: { isActive: true }, include: { slot: { select: { code: true } } } }))
  return {
    columns: [col('number', 'Number'), col('kind', 'Kind'), col('model', 'Make and model'), col('unit', 'Unit'), col('owner', 'Owner'), col('sticker', 'Sticker'), col('slot', 'Slot')],
    rows: rows.map((v): ReportRow => ({ cells: { number: v.registrationNo, kind: vehicleKindLabel(v.kind), model: v.makeModel, unit: v.unitNumber, owner: v.ownerName, sticker: v.stickerNo, slot: v.slot?.code ?? null } })),
    empty: 'No vehicles recorded yet',
  }
}

async function unitRegister({ db }: ReportContext) {
  const units = await unitsInOrder(db)
  const areas = new Map((await db.unit.findMany({ select: { id: true, category: true, configuration: true, floorNumber: true, carpetAreaSqft: true, builtupAreaSqft: true } })).map((u) => [u.id, u]))
  return {
    columns: [col('unit', 'Unit'), col('building', 'Building'), col('floor', 'Floor', 'number'), col('kind', 'Kind'), col('type', 'Type'), col('member', 'Member'), col('carpet', 'Carpet sq ft', 'number', true), col('builtup', 'Built-up sq ft', 'number', true)],
    rows: units.filter((u) => u.isActive).map((u): ReportRow => {
      const a = areas.get(u.id)!
      return { href: `/units/${u.id}`, cells: { unit: u.unitNumber, building: u.building, floor: a.floorNumber, kind: categoryLabel(a.category), type: a.configuration, member: u.member, carpet: a.carpetAreaSqft, builtup: a.builtupAreaSqft } }
    }),
    empty: 'No units yet',
  }
}

async function resolutions(ctx: ReportContext) {
  const rows = await ctx.db.meeting.findMany({ where: { status: 'HELD', meetingDate: { gte: ctx.from, lt: addDays(ctx.to, 1) } }, orderBy: { meetingDate: 'asc' }, include: { items: { orderBy: { sequence: 'asc' } } } })
  return {
    columns: [col('date', 'Date', 'date'), col('meeting', 'Meeting'), col('matter', 'Matter'), col('resolution', 'Resolution'), col('by', 'Proposed / seconded'), col('for', 'For', 'number'), col('against', 'Against', 'number'), col('result', 'Result')],
    rows: rows.flatMap((m) => m.items.map((i): ReportRow => ({ href: `/meetings/${m.id}`, cells: {
      date: day(m.meetingDate), meeting: m.title || meetingKind(m.kind).label, matter: i.title, resolution: i.resolution, by: [i.proposedBy, i.secondedBy].filter(Boolean).join(' / '), for: i.votesFor, against: i.votesAgainst, result: i.result ? RESOLUTION_RESULT[i.result]?.label ?? i.result : null,
    } }))),
    empty: 'No meetings held in these dates',
  }
}

async function letters(ctx: ReportContext) {
  const rows = await ctx.db.letter.findMany({ where: { status: { not: 'DRAFT' }, letterDate: { gte: ctx.from, lt: addDays(ctx.to, 1) } }, orderBy: [{ letterDate: 'asc' }, { number: 'asc' }], include: { unit: { select: { unitNumber: true } } } })
  return {
    columns: [col('no', 'Number'), col('date', 'Date', 'date'), col('kind', 'Letter'), col('to', 'To'), col('subject', 'Subject'), col('unit', 'Unit'), col('status', 'Status')],
    rows: rows.map((l): ReportRow => ({ href: `/letters/${l.id}`, cells: { no: l.number, date: day(l.letterDate), kind: letterKindLabel(l.kind), to: l.toName, subject: l.subject, unit: l.unit?.unitNumber ?? null, status: LETTER_STATUS[l.status]?.label ?? l.status } })),
    empty: 'No letters issued in these dates',
  }
}

const reg = (key: string, title: string, about: string, load: ReportDef['load'], takes: ReportDef['takes'] = 'nothing'): ReportDef => ({ key, title, about, group: GROUP, takes, permission: 'view', load })

export const REGISTER_REPORTS: readonly ReportDef[] = [
  reg('members', 'Register of members', 'Every member, present and past, with shares and nominee (Form I)', membersRegister),
  reg('member-list', 'List of members', 'Present members, one line a unit (Form J)', memberList),
  reg('units', 'Register of units', 'Every unit with its type and area', unitRegister),
  reg('shares', 'Share register', 'Certificates, share numbers and holders', shares),
  reg('transfers', 'Transfer register', 'Every change of names on a certificate', transfers, 'period'),
  reg('nominations', 'Nomination register', 'Who each member has nominated', nominations),
  reg('tenants', 'Tenant register', 'Rent agreements, police verification and NOCs', tenants),
  reg('parking', 'Parking register', 'Every slot and who has it', parking),
  reg('vehicles', 'Vehicle register', 'Vehicles, stickers and slots', vehicles),
  reg('resolutions', 'Register of resolutions', 'What each meeting decided', resolutions, 'period'),
  reg('letters', 'Letters sent', 'Letters issued, by number', letters, 'period'),
]
