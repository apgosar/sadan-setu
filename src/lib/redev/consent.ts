import { z } from 'zod'
import { audit } from '@/lib/audit'
import { dayOf, isoDay } from '@/lib/billing/periods'
import { transaction, type SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { neededDay, oneOf, optDay, optText, type Actor } from '@/lib/fields'
import { unitsInOrder } from '@/lib/reports/dues'
import { REDEV_CONSENT, REDEV_VOTES } from '@/lib/status'
import { REDEV_STEPS } from './steps'

/** Members' votes and written consents, one for each unit in use, and where the society is on the legal steps. */

const choice = (values: Record<string, unknown>, message: string) => z.preprocess((v) => v || null, oneOf(Object.keys(values), message).nullable())
/** What is left empty is not changed */
export const ConsentSchema = z.object({
  unitIds: z.array(z.string().min(1)).min(1, 'Choose the units').max(2000),
  vote: choice({ ...REDEV_VOTES, NONE: 1 }, 'Choose the vote'), votedOn: optDay('Enter the date of the meeting'),
  consent: choice(REDEV_CONSENT, 'Choose the consent'), consentOn: optDay('Enter the date of the consent'), note: optText(500),
}).superRefine((d, ctx) => {
  const bad = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })
  if (!d.vote && !d.consent && !d.note) bad('vote', 'Choose the vote or the consent to record')
  if ((d.vote === 'FOR' || d.vote === 'AGAINST') && !d.votedOn) bad('votedOn', 'Enter the date of the meeting')
  if ((d.consent === 'GIVEN' || d.consent === 'REFUSED') && !d.consentOn) bad('consentOn', 'Enter the date of the consent')
  for (const [path, day] of [['votedOn', d.votedOn], ['consentOn', d.consentOn]] as const) if (day && day > dayOf(new Date())) bad(path, 'The date cannot be in the future')
})
export const PercentSchema = z.object({ percent: z.coerce.number({ message: 'Enter the percent' }).int('Enter a whole number').min(51, 'It cannot be less than 51').max(100, 'It cannot be more than 100') })
export const StepSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('TODO'), dueDate: optDay('Enter a valid date'), note: optText(1000) }),
  z.object({ status: z.literal('DONE'), doneOn: neededDay('Enter the date it was done').refine((d) => d <= dayOf(new Date()), 'The date cannot be in the future'), note: optText(1000) }),
  z.object({ status: z.literal('NOT_NEEDED'), note: optText(1000) }),
])

/** The names of a unit's owners, in one line; what a consent is given by */
const ownersOf = (owners: { name: string }[]) => owners.map((o) => o.name).join(', ') || null

export async function recordConsents(db: SocietyDb, actor: Actor, input: z.infer<typeof ConsentSchema>) {
  const ids = [...new Set(input.unitIds)]
  const units = await db.unit.findMany({ where: { id: { in: ids }, isActive: true }, select: { id: true, unitNumber: true, redevConsent: true, owners: { where: { toDate: null }, orderBy: [{ holderOrder: 'asc' }, { createdAt: 'asc' }], select: { name: true } } } })
  if (units.length !== ids.length) throw fail('invalid', 'Choose units of this society that are in use')
  await transaction(db, async (tx) => {
    for (const u of units) {
      const data = {
        ...(input.vote && (input.vote === 'NONE' ? { vote: null, votedOn: null } : { vote: input.vote, votedOn: input.votedOn })),
        ...(input.consent && (input.consent === 'PENDING' ? { consent: 'PENDING', consentOn: null, givenBy: null } : { consent: input.consent, consentOn: input.consentOn, givenBy: ownersOf(u.owners) })),
        ...(input.note && { note: input.note }),
      }
      await tx.redevConsent.upsert({ where: { unitId: u.id }, update: data, create: { societyId: actor.societyId, unitId: u.id, ...data } })
    }
  })
  for (const u of units) {
    const old = u.redevConsent
    await audit({ ...actor, entityType: 'redevConsent', entityId: u.id, action: 'updated', oldValues: { vote: old?.vote ?? null, votedOn: old?.votedOn ?? null, consent: old?.consent ?? 'PENDING', consentOn: old?.consentOn ?? null, note: old?.note ?? null },
      newValues: { unit: u.unitNumber, ...(input.vote && { vote: input.vote === 'NONE' ? null : input.vote, votedOn: input.votedOn }), ...(input.consent && { consent: input.consent, consentOn: input.consentOn }), ...(input.note && { note: input.note }) } })
  }
  return units.length
}

export async function setConsentPercent(db: SocietyDb, actor: Actor, percent: number) {
  const old = await db.society.findUniqueOrThrow({ where: { id: actor.societyId }, select: { redevConsentPercent: true } })
  await db.society.update({ where: { id: actor.societyId }, data: { redevConsentPercent: percent } })
  await audit({ ...actor, entityType: 'redevConsent', entityId: actor.societyId, action: 'updated', oldValues: old, newValues: { redevConsentPercent: percent } })
}

/** Every unit in use with its vote and consent, in the order of the building */
export async function consentRegister(db: SocietyDb) {
  const [units, rows] = await Promise.all([unitsInOrder(db), db.unit.findMany({ where: { isActive: true }, select: { id: true, redevConsent: true, owners: { where: { toDate: null }, orderBy: [{ holderOrder: 'asc' }, { createdAt: 'asc' }], select: { name: true } } } })])
  const byUnit = new Map(rows.map((r) => [r.id, r]))
  return units.filter((u) => u.isActive).map((u) => {
    const { redevConsent: c, owners } = byUnit.get(u.id)!
    return {
      id: u.id, unitNumber: u.unitNumber, building: u.building, member: u.member, vote: c?.vote ?? null, votedOn: c?.votedOn ? isoDay(c.votedOn) : null,
      consent: c?.consent ?? 'PENDING', consentOn: c?.consentOn ? isoDay(c.consentOn) : null, note: c?.note ?? null, givenBy: c?.givenBy ?? null,
      // Sold, or a name added, since: the consent on file is not of the members there now
      changedOwner: !!c && c.consent !== 'PENDING' && c.givenBy !== ownersOf(owners),
    }
  })
}
export type ConsentView = Awaited<ReturnType<typeof consentRegister>>[number]

export async function saveStep(db: SocietyDb, actor: Actor, key: string, input: z.infer<typeof StepSchema>) {
  if (!REDEV_STEPS.some((s) => s.key === key)) throw fail('notFound', 'Step not found')
  const where = { societyId_key: { societyId: actor.societyId, key } }
  const old = await db.redevStep.findUnique({ where })
  const data = { status: input.status, note: input.note, doneOn: input.status === 'DONE' ? input.doneOn : null, ...(input.status === 'TODO' && { dueDate: input.dueDate }) }
  await db.redevStep.upsert({ where, update: data, create: { societyId: actor.societyId, key, ...data } })
  await audit({ ...actor, entityType: 'redevStep', entityId: key, action: 'updated', oldValues: old && { status: old.status, dueDate: old.dueDate, doneOn: old.doneOn, note: old.note }, newValues: data })
}

/** All the steps, in order, with where the society is on each */
export async function stepList(db: SocietyDb) {
  const rows = new Map((await db.redevStep.findMany()).map((r) => [r.key, r]))
  return REDEV_STEPS.map((s) => {
    const r = rows.get(s.key)
    return { ...s, status: r?.status ?? 'TODO', dueDate: r?.dueDate ? isoDay(r.dueDate) : null, doneOn: r?.doneOn ? isoDay(r.doneOn) : null, note: r?.note ?? null }
  })
}
