import { z } from 'zod'
import { audit } from '@/lib/audit'
import { billingSettings, unitAccount } from '@/lib/billing/accounts'
import { dayOf, financialYear } from '@/lib/billing/periods'
import { transaction, type SocietyDb } from '@/lib/db'
import { refuseIfPapers } from '@/lib/documents'
import { fail } from '@/lib/errors'
import { needed, neededDay, optText, type Actor } from '@/lib/fields'
import { formatDateLong, formatPaise } from '@/lib/format'
import { formatSerial, nextNumber } from '@/lib/numbering'
import { renderHtmlToPdf } from '@/lib/pdf/renderer'
import { e, letterhead, page, type SocietyRow } from '@/lib/pdf/society-page'
import { currentRentAgreement } from '@/lib/unit-health'
import { hasBlanks, letterKind, type LetterFacts } from './letter-templates'

/** Letters on the society's letterhead: written from a unit's records, changed as a draft, then issued with a number. */

export const NewLetterSchema = z.object({ kind: needed('Choose the letter'), unitId: optText() })
export const LetterSchema = z.object({
  letterDate: neededDay('Enter the date of the letter'),
  toName: needed('Say who the letter is to', 400),
  subject: needed('Enter the subject', 200),
  body: needed('Write the letter', 10_000),
})
export const LetterActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('issue') }),
  z.object({ action: z.literal('cancel'), cancelNote: needed('Say why it is cancelled', 300) }),
])

async function facts(db: SocietyDb, societyId: string, unitId: string | null): Promise<LetterFacts> {
  const society = await db.society.findUniqueOrThrow({ where: { id: societyId }, select: { name: true } })
  const none = { societyName: society.name, unit: '', building: '', members: [], areaSqft: null, balancePaise: 0, asOn: dayOf(new Date()), memberSince: null, tenant: null, nominees: [], parking: [], certificateNo: null }
  if (!unitId) return none
  const [u, settings] = await Promise.all([
    db.unit.findUnique({
      where: { id: unitId },
      include: {
        building: { select: { name: true } }, owners: { where: { toDate: null }, orderBy: { holderOrder: 'asc' } }, rentAgreements: true, nominations: { orderBy: { createdAt: 'asc' } },
        allotments: { where: { toDate: null }, include: { slot: { select: { code: true } } } }, certificates: { where: { status: 'CURRENT' }, take: 1 },
      },
    }),
    billingSettings(db, societyId),
  ])
  if (!u) throw fail('notFound', 'Unit not found')
  const account = await unitAccount(db, settings, unitId)
  const rent = currentRentAgreement(u.rentAgreements)
  return {
    ...none, unit: u.unitNumber, building: u.building.name, members: u.owners.map((o) => o.name), areaSqft: u.carpetAreaSqft, balancePaise: account.balancePaise,
    memberSince: u.owners[0]?.fromDate ?? null, tenant: rent ? { names: rent.tenantNames, from: rent.startDate, to: rent.endDate } : null,
    nominees: u.nominations.map((n) => ({ name: n.nomineeName, relationship: n.relationship, sharePercent: n.sharePercent })),
    parking: u.allotments.map((a) => a.slot.code), certificateNo: u.certificates[0]?.certificateNo ?? null,
  }
}

/** A certificate that nothing is owed cannot be made, or issued, for a unit that owes */
const refuseIfOwing = (kind: string, f: LetterFacts) => {
  if (letterKind(kind)?.onlyWhenPaid && f.balancePaise > 0) throw fail('conflict', `${f.unit} owes ${formatPaise(f.balancePaise)}, so this certificate cannot be given`)
}

export async function createLetter(db: SocietyDb, actor: Actor, input: z.infer<typeof NewLetterSchema>) {
  const kind = letterKind(input.kind)
  if (!kind) throw fail('invalid', 'Choose the letter')
  if (kind.unit && !input.unitId) throw fail('invalid', 'Choose the unit the letter is about')
  const f = await facts(db, actor.societyId, input.unitId)
  refuseIfOwing(kind.value, f)
  const letter = await db.letter.create({ data: { societyId: actor.societyId, unitId: input.unitId, kind: kind.value, letterDate: f.asOn, createdById: actor.userId, ...kind.text(f) } })
  await audit({ ...actor, entityType: 'letter', entityId: letter.id, action: 'created', newValues: { kind: kind.label, unitId: input.unitId } })
  return letter
}

async function find(db: SocietyDb, id: string) {
  const letter = await db.letter.findUnique({ where: { id } })
  if (!letter) throw fail('notFound', 'Letter not found')
  return letter
}
async function draft(db: SocietyDb, id: string) {
  const letter = await find(db, id)
  if (letter.status !== 'DRAFT') throw fail('conflict', 'This letter is already issued, so it cannot be changed. Cancel it and write a new one')
  return letter
}

export async function updateLetter(db: SocietyDb, actor: Actor, id: string, input: z.infer<typeof LetterSchema>) {
  const old = await draft(db, id)
  const { count } = await db.letter.updateMany({ where: { id, status: 'DRAFT' }, data: input })
  if (!count) throw fail('conflict', 'This letter has just been issued, so it cannot be changed')
  await audit({ ...actor, entityType: 'letter', entityId: id, action: 'updated', newValues: input, oldValues: { letterDate: old.letterDate, toName: old.toName, subject: old.subject, body: old.body } })
}

export async function deleteLetter(db: SocietyDb, actor: Actor, id: string) {
  const old = await draft(db, id)
  await refuseIfPapers(db, 'letter', id)
  const { count } = await db.letter.deleteMany({ where: { id, status: 'DRAFT' } })
  if (!count) throw fail('conflict', 'This letter has just been issued, so it stays in the record')
  await audit({ ...actor, entityType: 'letter', entityId: id, action: 'deleted', oldValues: { subject: old.subject, toName: old.toName, unitId: old.unitId } })
}

export async function actOnLetter(db: SocietyDb, actor: Actor, id: string, input: z.infer<typeof LetterActionSchema>) {
  if (input.action === 'cancel') {
    const letter = await find(db, id)
    if (letter.status !== 'ISSUED') throw fail('conflict', 'Only an issued letter can be cancelled')
    await db.letter.update({ where: { id }, data: { status: 'CANCELLED', cancelNote: input.cancelNote } })
    await audit({ ...actor, entityType: 'letter', entityId: id, action: 'cancelled', newValues: { number: letter.number, subject: letter.subject, unitId: letter.unitId, note: input.cancelNote } })
    return
  }
  const letter = await draft(db, id)
  const parsed = LetterSchema.safeParse(letter)
  if (!parsed.success) throw fail('invalid', parsed.error.issues[0].message)
  if (hasBlanks(letter.toName, letter.subject, letter.body)) throw fail('invalid', 'Fill in the blanks (_____) in the letter first')
  refuseIfOwing(letter.kind, await facts(db, actor.societyId, letter.unitId))
  const number = await transaction(db, async (tx) => {
    const fy = financialYear(letter.letterDate)
    const n = formatSerial(`L/${fy}`, await nextNumber(tx, actor.societyId, `letter:${fy}`), 4, '/')
    const { count } = await tx.letter.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'ISSUED', number: n, issuedAt: new Date() } })
    if (!count) throw fail('conflict', 'This letter is already issued')
    return n
  })
  await audit({ ...actor, entityType: 'letter', entityId: id, action: 'issued', newValues: { number, subject: letter.subject, unitId: letter.unitId } })
}

type LetterRow = Awaited<ReturnType<typeof find>>
const STYLE = `
  body { font-size: 13px; line-height: 1.6; }
  .ref { display: flex; justify-content: space-between; margin: 18px 0; }
  .to, .body { white-space: pre-wrap; }
  .subject { font-weight: bold; margin: 18px 0; }
  .body { text-align: justify; }
`
export const letterHtml = (society: SocietyRow, l: LetterRow) => page(l.subject || 'Letter', `
  ${letterhead(society)}
  ${l.status === 'ISSUED' ? '' : `<div class="stamp">${l.status === 'DRAFT' ? 'DRAFT' : 'CANCELLED'}</div>`}
  <div class="ref"><span>Ref. No. ${e(l.number ?? '')}</span><span>Date: ${formatDateLong(l.letterDate)}</span></div>
  <div class="to">${/^to whom/i.test(l.toName) ? '' : 'To,\n'}${e(l.toName)}</div>
  <div class="subject">Subject: ${e(l.subject)}</div>
  <div class="body">${e(l.body)}</div>
  <div class="sign"><span></span><span>For <strong>${e(society.name)}</strong><br><br><br>Hon. Secretary / Chairman</span></div>
`, STYLE)

export async function letterPdf(db: SocietyDb, societyId: string, id: string) {
  const [letter, society] = await Promise.all([find(db, id), db.society.findUniqueOrThrow({ where: { id: societyId } })])
  return { pdf: await renderHtmlToPdf(letterHtml(society, letter), { margin: '18mm' }), letter }
}
