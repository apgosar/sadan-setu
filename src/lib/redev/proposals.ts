import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { audit } from '@/lib/audit'
import type { SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { toPaise } from '@/lib/money'
import { normalizePhone, PHONE_ERROR } from '@/lib/phone'
import { PROPOSAL_STATUS } from '@/lib/status'
import { AREA_BASES } from '@/lib/unit-area'
import { CORPUS_ON, EXTRA_AREA_MODES, type CompareUnit, type OfferTerms } from './compare'

/** Redevelopment proposals: the form's input (rupees) checked and stored (paise), and read back for the comparison. */

interface Actor { societyId: string; userId: string }

const blank = (v: unknown) => v === '' || v === null || v === undefined
/** An optional number from a form field ("" = not given) */
const optNumber = (msg: string, max = 1e12) => z.preprocess((v) => (blank(v) ? null : v), z.coerce.number({ message: msg }).min(0, msg).max(max, msg).nullable())
const money = (msg: string) => optNumber(msg, 1e11).transform((v) => (v == null ? null : toPaise(v)))
const text = (max: number) => z.preprocess((v) => (blank(v) ? null : String(v).trim() || null), z.string().max(max).nullable())
const date = (msg: string) => z.preprocess((v) => (blank(v) ? null : v), z.coerce.date({ message: msg }).nullable())
const oneOf = <T extends readonly { value: string }[]>(list: T, msg: string) => z.enum(list.map((x) => x.value) as [string, ...string[]], { message: msg })

export const ProposalSchema = z.object({
  developerName: z.string().trim().min(1, 'Enter the developer\'s name').max(120),
  contactName: text(120),
  contactMobile: text(40).transform((v, ctx) => {
    const r = normalizePhone(v)
    if (!r.ok) { ctx.addIssue({ code: 'custom', message: PHONE_ERROR }); return z.NEVER }
    return r.value
  }),
  receivedOn: z.coerce.date({ message: 'Enter the date the offer was received' }),
  validUntil: date('Enter a valid date'),
  status: oneOf(Object.keys(PROPOSAL_STATUS).map((value) => ({ value })), 'Choose a status').default('RECEIVED'),
  areaBasis: oneOf(AREA_BASES, 'Choose the area the offer is on'),
  extraAreaMode: oneOf(EXTRA_AREA_MODES, 'Choose how the extra area is offered'),
  extraAreaPercent: optNumber('Enter the extra area as a percentage', 1000),
  extraAreaSqft: optNumber('Enter the extra sq ft', 100000),
  newAreaByConfiguration: z.record(z.string().max(40), z.coerce.number().min(0).max(100000)).nullable().optional(),
  rentPerSqft: money('Enter the rent a sq ft').transform((v) => v ?? 0),
  rentMonths: optNumber('Enter the months of rent', 240).transform((v) => Math.round(v ?? 0)),
  rentEscalationPercent: optNumber('Enter the yearly rent increase', 100).transform((v) => v ?? 0),
  corpusPerSqft: money('Enter the corpus a sq ft').transform((v) => v ?? 0),
  corpusOn: oneOf(CORPUS_ON, 'Choose the area the corpus is on'),
  shifting: money('Enter the shifting charges').transform((v) => v ?? 0),
  brokerageMonths: optNumber('Enter the months of brokerage', 24).transform((v) => v ?? 0),
  hardship: money('Enter the hardship allowance').transform((v) => v ?? 0),
  commercialExtraAreaPercent: optNumber('Enter the extra area for shops as a percentage', 1000),
  commercialRentPerSqft: money('Enter the rent a sq ft for shops'),
  commercialCorpusPerSqft: money('Enter the corpus a sq ft for shops'),
  parkingPerUnit: optNumber('Enter the parking slots per flat', 10),
  constructionMonths: optNumber('Enter the months to build', 240).transform((v) => (v == null ? null : Math.round(v))),
  delayPenalty: money('Enter the penalty a month'),
  bankGuarantee: money('Enter the bank guarantee'),
  amenities: text(2000),
  notes: text(4000),
}).superRefine((p, ctx) => {
  const need = (ok: boolean, path: string, message: string) => { if (!ok) ctx.addIssue({ code: 'custom', path: [path], message }) }
  if (p.extraAreaMode === 'PERCENT') need(p.extraAreaPercent != null, 'extraAreaPercent', 'Enter the extra area as a percentage')
  if (p.extraAreaMode === 'FIXED') need(p.extraAreaSqft != null, 'extraAreaSqft', 'Enter the extra sq ft for each unit')
  if (p.extraAreaMode === 'BY_CONFIGURATION') need(Object.keys(p.newAreaByConfiguration ?? {}).length > 0, 'newAreaByConfiguration', 'Enter the new area for at least one configuration')
  if (p.validUntil) need(p.validUntil >= p.receivedOn, 'validUntil', 'The offer cannot end before it was received')
})
export type ProposalInput = z.infer<typeof ProposalSchema>

function data(p: ProposalInput) {
  return {
    developerName: p.developerName, contactName: p.contactName, contactMobile: p.contactMobile, receivedOn: p.receivedOn, validUntil: p.validUntil,
    status: p.status, areaBasis: p.areaBasis, extraAreaMode: p.extraAreaMode,
    extraAreaPercent: p.extraAreaMode === 'PERCENT' ? p.extraAreaPercent : null,
    extraAreaSqft: p.extraAreaMode === 'FIXED' ? p.extraAreaSqft : null,
    newAreaByConfiguration: p.extraAreaMode === 'BY_CONFIGURATION' ? (p.newAreaByConfiguration ?? {}) : Prisma.DbNull,
    rentPerSqftPaise: p.rentPerSqft, rentMonths: p.rentMonths, rentEscalationPercent: p.rentEscalationPercent,
    corpusPerSqftPaise: p.corpusPerSqft, corpusOn: p.corpusOn, shiftingPaise: p.shifting, brokerageMonths: p.brokerageMonths, hardshipPaise: p.hardship,
    commercialExtraAreaPercent: p.commercialExtraAreaPercent, commercialRentPerSqftPaise: p.commercialRentPerSqft, commercialCorpusPerSqftPaise: p.commercialCorpusPerSqft,
    parkingPerUnit: p.parkingPerUnit, constructionMonths: p.constructionMonths, delayPenaltyPaise: p.delayPenalty,
    bankGuaranteePaise: p.bankGuarantee == null ? null : BigInt(p.bankGuarantee), amenities: p.amenities, notes: p.notes,
  }
}

/** Audit values: the bank guarantee as a number (BigInt does not go into JSON) */
const auditable = (p: ProposalInput) => ({ ...p, receivedOn: p.receivedOn.toISOString(), validUntil: p.validUntil?.toISOString() ?? null })

export async function createProposal(db: SocietyDb, actor: Actor, p: ProposalInput) {
  const row = await db.redevProposal.create({ data: { ...data(p), societyId: actor.societyId, createdById: actor.userId } })
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'redevProposal', entityId: row.id, action: 'created', newValues: auditable(p) })
  return row
}

export async function updateProposal(db: SocietyDb, actor: Actor, id: string, p: ProposalInput) {
  const old = await db.redevProposal.findUnique({ where: { id }, select: { id: true } })
  if (!old) throw fail('notFound', 'Proposal not found')
  await db.redevProposal.update({ where: { id }, data: data(p) })
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'redevProposal', entityId: id, action: 'updated', newValues: auditable(p) })
}

export async function deleteProposal(db: SocietyDb, actor: Actor, id: string) {
  const old = await db.redevProposal.findUnique({ where: { id }, select: { developerName: true } })
  if (!old) throw fail('notFound', 'Proposal not found')
  const docs = await db.document.count({ where: { entityType: 'proposal', entityId: id } })
  if (docs > 0) throw fail('conflict', 'Remove the proposal\'s documents first')
  await db.redevProposal.delete({ where: { id } })
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'redevProposal', entityId: id, action: 'deleted', oldValues: old })
}

export const MarketRateSchema = z.object({ marketRate: money('Enter the market rate a sq ft') })

export async function setMarketRate(db: SocietyDb, actor: Actor, paise: number | null) {
  await db.society.update({ where: { id: actor.societyId }, data: { redevMarketRatePaise: paise } })
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'society', entityId: actor.societyId, action: 'redevelopment market rate set', newValues: { marketRatePaise: paise } })
}

type Row = NonNullable<Awaited<ReturnType<SocietyDb['redevProposal']['findUnique']>>>

/** A stored proposal as the comparison (and the client) takes it: plain numbers and ISO dates. */
export function offerTerms(r: Row): OfferTerms & { status: string; receivedOn: string; contactName: string | null; contactMobile: string | null; notes: string | null } {
  return {
    id: r.id, developerName: r.developerName, status: r.status, receivedOn: r.receivedOn.toISOString(), validUntil: r.validUntil?.toISOString() ?? null,
    contactName: r.contactName, contactMobile: r.contactMobile, areaBasis: r.areaBasis, extraAreaMode: r.extraAreaMode,
    extraAreaPercent: r.extraAreaPercent, extraAreaSqft: r.extraAreaSqft, newAreaByConfiguration: (r.newAreaByConfiguration as Record<string, number> | null) ?? null,
    rentPerSqftPaise: r.rentPerSqftPaise, rentMonths: r.rentMonths, rentEscalationPercent: r.rentEscalationPercent,
    corpusPerSqftPaise: r.corpusPerSqftPaise, corpusOn: r.corpusOn, shiftingPaise: r.shiftingPaise, brokerageMonths: r.brokerageMonths,
    hardshipPaise: r.hardshipPaise, commercialExtraAreaPercent: r.commercialExtraAreaPercent, commercialRentPerSqftPaise: r.commercialRentPerSqftPaise,
    commercialCorpusPerSqftPaise: r.commercialCorpusPerSqftPaise, parkingPerUnit: r.parkingPerUnit, constructionMonths: r.constructionMonths,
    delayPenaltyPaise: r.delayPenaltyPaise, bankGuaranteePaise: r.bankGuaranteePaise == null ? null : Number(r.bankGuaranteePaise),
    amenities: r.amenities, notes: r.notes,
  }
}
export type ProposalView = ReturnType<typeof offerTerms>

/** Every unit, in building and floor order, with the areas an offer is worked out on. */
export async function compareUnits(db: SocietyDb): Promise<CompareUnit[]> {
  const units = await db.unit.findMany({
    where: { isActive: true },
    orderBy: [{ building: { sequence: 'asc' } }, { floorNumber: 'asc' }, { unitNumber: 'asc' }],
    select: { id: true, unitNumber: true, category: true, configuration: true, carpetAreaSqft: true, builtupAreaSqft: true, agreementAreaSqft: true, building: { select: { name: true } } },
  })
  return units.map((u) => ({
    id: u.id, label: `${u.unitNumber} · ${u.building.name}`, category: u.category, configuration: u.configuration,
    carpetAreaSqft: u.carpetAreaSqft, builtupAreaSqft: u.builtupAreaSqft, agreementAreaSqft: u.agreementAreaSqft,
  }))
}

/** The proposals to compare, in the order asked for; 2 to 5 of them. */
export async function loadOffers(db: SocietyDb, ids: string[]) {
  const unique = [...new Set(ids)].slice(0, 5)
  const rows = await db.redevProposal.findMany({ where: { id: { in: unique } } })
  return unique.map((id) => rows.find((r) => r.id === id)).filter((r): r is Row => !!r).map(offerTerms)
}
