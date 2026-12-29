import { z } from 'zod'
import { audit } from '@/lib/audit'
import { dayOf } from '@/lib/billing/periods'
import { transaction, type SocietyDb } from '@/lib/db'
import { refuseIfPapers } from '@/lib/documents'
import { fail } from '@/lib/errors'
import { needed, neededDay, optDay, optInt, optText, type Actor } from '@/lib/fields'
import { addMonths, deadlineStatus, STANDARD_DEADLINES } from './standard-deadlines'

/** The society's list of things to do by a date. A repeating one brings the next when it is done. */

export const DeadlineSchema = z.object({
  title: needed('Say what has to be done', 160),
  basis: optText(300),
  dueDate: neededDay('Enter the date it is due'),
  repeatMonths: optInt('Choose how often it comes', 240).transform((v) => v || null),
  remindDays: optInt('Enter the days before, up to 365', 365).transform((v) => v ?? 30),
})
export const DeadlineActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('done'), doneOn: neededDay('Enter the date it was done'), doneNote: optText(500) }),
  z.object({ action: z.literal('undo') }),
])
export const StandardDeadlinesSchema = z.object({
  items: z.array(z.object({ key: z.string(), dueDate: optDay('Enter a valid date') })).min(1, 'Choose at least one').max(50),
})

type DeadlineInput = z.infer<typeof DeadlineSchema>
const log = (actor: Actor, entityId: string, action: string, newValues: unknown, oldValues?: unknown) => audit({ ...actor, entityType: 'deadline', entityId, action, newValues, oldValues })

async function find(db: SocietyDb, id: string) {
  const row = await db.deadline.findUnique({ where: { id } })
  if (!row) throw fail('notFound', 'Deadline not found')
  return row
}

export async function createDeadline(db: SocietyDb, actor: Actor, input: DeadlineInput) {
  const row = await db.deadline.create({ data: { ...input, societyId: actor.societyId } })
  await log(actor, row.id, 'created', input)
  return row
}

export async function updateDeadline(db: SocietyDb, actor: Actor, id: string, input: DeadlineInput) {
  const old = await find(db, id)
  if (old.doneOn) throw fail('conflict', 'This is already done. Undo it first to change it')
  await db.deadline.update({ where: { id }, data: input })
  await log(actor, id, 'updated', input, { title: old.title, basis: old.basis, dueDate: old.dueDate, repeatMonths: old.repeatMonths, remindDays: old.remindDays })
}

export async function deleteDeadline(db: SocietyDb, actor: Actor, id: string) {
  const old = await find(db, id)
  if (old.doneOn) throw fail('conflict', 'This is already done, so it stays in the record')
  await refuseIfPapers(db, 'deadline', id)
  await db.deadline.delete({ where: { id } })
  await log(actor, id, 'deleted', undefined, { title: old.title, dueDate: old.dueDate })
}

/** The standard ones chosen from the list; one already on the list and not done is left alone. */
export async function addStandardDeadlines(db: SocietyDb, actor: Actor, items: z.infer<typeof StandardDeadlinesSchema>['items']) {
  const open = new Set((await db.deadline.findMany({ where: { doneOn: null, standardKey: { not: null } }, select: { standardKey: true } })).map((d) => d.standardKey))
  const rows = items.flatMap((i) => {
    const s = STANDARD_DEADLINES.find((x) => x.key === i.key)
    if (!s || open.has(s.key)) return []
    if (!i.dueDate) throw fail('invalid', `Enter the date for: ${s.title}`)
    open.add(s.key)
    return [{ societyId: actor.societyId, title: s.title, basis: s.basis, dueDate: i.dueDate, repeatMonths: s.repeatMonths, remindDays: s.remindDays ?? 30, standardKey: s.key }]
  })
  if (rows.length === 0) throw fail('conflict', 'These are already on the list')
  await db.deadline.createMany({ data: rows })
  await log(actor, actor.societyId, 'standard list added', { items: rows.map((r) => r.title) })
  return rows.length
}

export async function actOnDeadline(db: SocietyDb, actor: Actor, id: string, input: z.infer<typeof DeadlineActionSchema>) {
  const d = await find(db, id)
  if (input.action === 'done') {
    if (d.doneOn) throw fail('conflict', 'This is already done')
    if (input.doneOn > dayOf(new Date())) throw fail('invalid', 'The date it was done cannot be in the future')
    await transaction(db, async (tx) => {
      const { count } = await tx.deadline.updateMany({ where: { id, doneOn: null }, data: { doneOn: input.doneOn, doneNote: input.doneNote } })
      if (!count) throw fail('conflict', 'This is already done')
      if (d.repeatMonths) {
        await tx.deadline.create({ data: { societyId: actor.societyId, title: d.title, basis: d.basis, dueDate: addMonths(d.dueDate, d.repeatMonths), repeatMonths: d.repeatMonths, remindDays: d.remindDays, standardKey: d.standardKey, previousId: d.id } })
      }
    })
    await log(actor, id, 'done', { title: d.title, doneOn: input.doneOn, doneNote: input.doneNote })
    return
  }
  if (!d.doneOn) throw fail('conflict', 'This is not done yet')
  const next = await db.deadline.findUnique({ where: { previousId: id } })
  if (next?.doneOn) throw fail('conflict', 'The next one is already done, so this cannot be undone')
  if (next) await refuseIfPapers(db, 'deadline', next.id)
  await transaction(db, async (tx) => {
    if (next) await tx.deadline.delete({ where: { id: next.id } })
    await tx.deadline.update({ where: { id }, data: { doneOn: null, doneNote: null } })
  })
  await log(actor, id, 'marked not done', { title: d.title }, { doneOn: d.doneOn, doneNote: d.doneNote })
}

/** What the dashboard shows: how many are late, how many are due soon, and the nearest */
export async function deadlineSummary(db: SocietyDb) {
  const open = await db.deadline.findMany({ where: { doneOn: null }, orderBy: { dueDate: 'asc' }, select: { title: true, dueDate: true, remindDays: true } })
  const status = open.map((d) => deadlineStatus(d))
  return { overdue: status.filter((s) => s === 'OVERDUE').length, soon: status.filter((s) => s === 'SOON').length, next: open[0] ?? null }
}
