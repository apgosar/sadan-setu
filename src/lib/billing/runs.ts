import { z } from 'zod'
import { assertUnlocked } from '@/lib/accounts/lock'
import { audit } from '@/lib/audit'
import { transaction, type SocietyDb, type SocietyTx } from '@/lib/db'
import { fail } from '@/lib/errors'
import { formatSerial, nextNumber } from '@/lib/numbering'
import { billingSettings, unitAccounts } from './accounts'
import { computeLines, type Head } from './heads'
import { addDays, cycleMonths, dayOf, financialYear, nextPeriod, periodFor, type Period } from './periods'
import { unitMobile } from './billable'

/**
 * Bill runs: the bills of one period for every unit. A run is made as drafts (worked out from the bill heads, the
 * units and their accounts), checked and corrected, then issued: issuing numbers the bills and from then on they count
 * in the units' dues. Only one run can be a draft at a time, and runs follow each other period by period.
 */

interface Actor { societyId: string; userId: string }
type Db = SocietyDb | SocietyTx

const LONG = { timeout: 120_000, maxWait: 10_000 }

/** Everything a head needs about each unit, in the order bills are numbered (building, floor, unit number). */
async function billableUnits(db: Db) {
  const units = await db.unit.findMany({
    where: { isActive: true },
    select: {
      id: true, unitNumber: true, floorNumber: true, category: true, configuration: true, occupancy: true,
      carpetAreaSqft: true, builtupAreaSqft: true, agreementAreaSqft: true, billingName: true, billingMobile: true,
      building: { select: { name: true, sequence: true } },
      owners: { where: { toDate: null }, orderBy: { holderOrder: 'asc' }, select: { name: true, mobile: true } },
      allotments: { where: { toDate: null, chargeable: true }, select: { id: true } },
    },
  })
  return units
    .sort((a, b) => a.building.sequence - b.building.sequence || a.building.name.localeCompare(b.building.name) || a.floorNumber - b.floorNumber || a.unitNumber.localeCompare(b.unitNumber, undefined, { numeric: true }))
    .map((u) => ({
      ...u,
      parkingSlots: u.allotments.length,
      billedToName: u.billingName || u.owners.map((o) => o.name).join(', ') || null,
      billedToMobile: unitMobile(u),
    }))
}

export async function activeHeads(db: Db): Promise<Head[]> {
  const heads = await db.billHead.findMany({ where: { isActive: true }, orderBy: [{ sequence: 'asc' }, { createdAt: 'asc' }] })
  return heads.map((h) => ({ ...h, rates: (h.rates as Record<string, number> | null) ?? null }))
}

/** The period the next run is for: the one after the last run, or the one that contains today. */
export async function suggestedPeriod(db: Db, cycle: string, today = new Date()): Promise<Period> {
  const last = await db.billRun.findFirst({ orderBy: { periodStart: 'desc' }, select: { periodEnd: true } })
  return last ? nextPeriod(cycle, { end: last.periodEnd }) : periodFor(cycle, today)
}

export const NewRunSchema = z.object({
  /** Any day in the period to bill */
  periodStart: z.coerce.date({ message: 'Choose the period' }),
  billDate: z.coerce.date({ message: 'Enter the bill date' }),
  dueDate: z.coerce.date({ message: 'Enter the due date' }),
}).refine((r) => dayOf(r.dueDate) >= dayOf(r.billDate), { message: 'The due date cannot be before the bill date', path: ['dueDate'] })

/** Works out one unit's draft bill: its lines, and its dues and interest as on the bill date. */
function draft(unit: Awaited<ReturnType<typeof billableUnits>>[number], heads: Head[], months: number, round: boolean, account: { balancePaise: number; unbilledInterestPaise: number } | undefined, keep: { headId: string | null; name: string; amountPaise: number; basis: string | null }[] = []) {
  const { lines } = computeLines(heads, unit, months, round)
  // Lines typed on the draft (manual heads, extra charges) survive a recalculation
  const all = [...lines.map((l) => ({ ...l, basis: l.basis as string | null })), ...keep]
  const chargesPaise = all.reduce((s, l) => s + l.amountPaise, 0)
  const interest = account?.unbilledInterestPaise ?? 0
  const interestPaise = round ? Math.round(interest / 100) * 100 : interest
  const previousBalancePaise = account?.balancePaise ?? 0
  return { lines: all, chargesPaise, interestPaise, previousBalancePaise, totalDuePaise: previousBalancePaise + chargesPaise + interestPaise }
}

export async function createRun(db: SocietyDb, actor: Actor, input: z.infer<typeof NewRunSchema>) {
  const settings = await billingSettings(db, actor.societyId)
  const period = periodFor(settings.billingCycle, input.periodStart)
  const billDate = dayOf(input.billDate)
  const dueDate = dayOf(input.dueDate)
  await assertUnlocked(db, actor.societyId, billDate)

  const [openDraft, clash, lastIssued] = await Promise.all([
    db.billRun.findFirst({ where: { status: 'DRAFT' }, select: { label: true } }),
    db.billRun.findFirst({ where: { periodEnd: { gte: period.start }, periodStart: { lte: period.end } }, select: { label: true } }),
    db.billRun.findFirst({ where: { status: 'ISSUED' }, orderBy: { billDate: 'desc' }, select: { billDate: true, label: true } }),
  ])
  if (openDraft) throw fail('conflict', `Issue or delete the draft bills for ${openDraft.label} first`)
  if (clash) throw fail('conflict', `Bills for ${clash.label} have already been made`)
  if (lastIssued && billDate < lastIssued.billDate) throw fail('invalid', `The bill date cannot be before the last bills (${lastIssued.label})`)

  const heads = await activeHeads(db)
  if (heads.length === 0) throw fail('invalid', 'Add the bill heads first')
  const units = await billableUnits(db)
  if (units.length === 0) throw fail('invalid', 'Add the society\'s units first')
  const accounts = await unitAccounts(db, settings, { asOf: billDate })
  const months = cycleMonths(settings.billingCycle)

  const run = await transaction(db, async (tx) => {
    const run = await tx.billRun.create({
      data: { societyId: actor.societyId, periodStart: period.start, periodEnd: period.end, label: period.label, billDate, dueDate, createdById: actor.userId },
    })
    for (const u of units) {
      const d = draft(u, heads, months, settings.roundBills, accounts.get(u.id))
      const bill = await tx.bill.create({
        data: {
          societyId: actor.societyId, runId: run.id, unitId: u.id, billDate, dueDate,
          chargesPaise: d.chargesPaise, interestPaise: d.interestPaise, previousBalancePaise: d.previousBalancePaise, totalDuePaise: d.totalDuePaise,
          billedToName: u.billedToName, billedToMobile: u.billedToMobile,
        },
      })
      if (d.lines.length) {
        await tx.billLine.createMany({ data: d.lines.map((l, i) => ({ societyId: actor.societyId, billId: bill.id, headId: l.headId, name: l.name, amountPaise: l.amountPaise, basis: l.basis, sequence: i })) })
      }
    }
    return run
  }, LONG)
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'billRun', entityId: run.id, action: 'created', newValues: { label: run.label, bills: units.length } })
  return run
}

async function draftRun(db: Db, runId: string) {
  const run = await db.billRun.findUnique({ where: { id: runId } })
  if (!run) throw fail('notFound', 'Bill run not found')
  if (run.status !== 'DRAFT') throw fail('invalid', 'These bills are already issued and cannot be changed')
  return run
}

/**
 * Works the draft bills out again (after a change to the bill heads, a unit or a payment). Lines typed on a bill are
 * kept; everything else is replaced.
 */
export async function recalculateRun(db: SocietyDb, actor: Actor, runId: string) {
  const run = await draftRun(db, runId)
  const settings = await billingSettings(db, actor.societyId)
  const [heads, units, accounts] = await Promise.all([activeHeads(db), billableUnits(db), unitAccounts(db, settings, { asOf: run.billDate, excludeRunId: run.id })])
  const manualHeadIds = new Set(heads.filter((h) => h.method === 'MANUAL').map((h) => h.id))
  const existing = await db.bill.findMany({ where: { runId }, include: { lines: true } })
  const byUnit = new Map(existing.map((b) => [b.unitId, b]))
  const months = cycleMonths(settings.billingCycle)

  await transaction(db, async (tx) => {
    for (const u of units) {
      const old = byUnit.get(u.id)
      // Typed lines: free lines, and lines of a head whose amount is typed on each bill
      const keep = (old?.lines ?? []).filter((l) => !l.headId || manualHeadIds.has(l.headId))
      const d = draft(u, heads, months, settings.roundBills, accounts.get(u.id), keep.map((l) => ({ headId: l.headId, name: l.name, amountPaise: l.amountPaise, basis: l.basis })))
      const data = { chargesPaise: d.chargesPaise, interestPaise: d.interestPaise, previousBalancePaise: d.previousBalancePaise, totalDuePaise: d.totalDuePaise, billedToName: u.billedToName, billedToMobile: u.billedToMobile }
      const bill = old
        ? await tx.bill.update({ where: { id: old.id }, data })
        : await tx.bill.create({ data: { ...data, societyId: actor.societyId, runId, unitId: u.id, billDate: run.billDate, dueDate: run.dueDate } })
      await tx.billLine.deleteMany({ where: { billId: bill.id } })
      if (d.lines.length) await tx.billLine.createMany({ data: d.lines.map((l, i) => ({ societyId: actor.societyId, billId: bill.id, headId: l.headId, name: l.name, amountPaise: l.amountPaise, basis: l.basis, sequence: i })) })
    }
    // A unit on a draft bill cannot be deleted or taken out of use (lib/units.ts), so there is no bill to remove
  }, LONG)
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'billRun', entityId: runId, action: 'recalculated' })
}

export const BillLinesSchema = z.object({
  lines: z.array(z.object({
    headId: z.string().nullable().optional(),
    name: z.string().trim().min(1, 'Name each line').max(80, 'A line name is too long'),
    amount: z.coerce.number({ message: 'Each amount must be a number' }).refine(Number.isFinite, 'Each amount must be a number').transform((r) => Math.round(r * 100)),
    basis: z.string().max(200).nullable().optional(),
  })).max(30, 'A bill can have at most 30 lines'),
})

/** Corrects the lines of one draft bill (a one-off charge, a waiver typed as a negative amount). */
export async function updateBillLines(db: SocietyDb, actor: Actor, billId: string, input: z.infer<typeof BillLinesSchema>) {
  const bill = await db.bill.findUnique({ where: { id: billId }, include: { lines: true } })
  if (!bill) throw fail('notFound', 'Bill not found')
  await draftRun(db, bill.runId)
  const headIds = input.lines.map((l) => l.headId).filter((id): id is string => !!id)
  if (headIds.length) {
    const found = await db.billHead.count({ where: { id: { in: headIds } } })
    if (found !== new Set(headIds).size) throw fail('invalid', 'Choose bill heads of this society')
  }
  const chargesPaise = input.lines.reduce((s, l) => s + l.amount, 0)
  await transaction(db, async (tx) => {
    await tx.billLine.deleteMany({ where: { billId } })
    if (input.lines.length) await tx.billLine.createMany({ data: input.lines.map((l, i) => ({ societyId: actor.societyId, billId, headId: l.headId ?? null, name: l.name, amountPaise: l.amount, basis: l.basis ?? null, sequence: i })) })
    await tx.bill.update({ where: { id: billId }, data: { chargesPaise, totalDuePaise: bill.previousBalancePaise + chargesPaise + bill.interestPaise } })
  })
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'bill', entityId: billId, action: 'lines changed', oldValues: { lines: bill.lines.map((l) => ({ name: l.name, amountPaise: l.amountPaise })) }, newValues: { lines: input.lines } })
}

/**
 * Issues a draft run: the dues and interest of every bill are brought up to date (payments may have come in since the
 * draft), bills with nothing to charge and nothing owed are dropped, and the rest are numbered B/26-27/0001 … in unit
 * order. From now on they count in the units' accounts.
 */
export async function issueRun(db: SocietyDb, actor: Actor, runId: string) {
  const run = await draftRun(db, runId)
  await assertUnlocked(db, actor.societyId, run.billDate)
  const settings = await billingSettings(db, actor.societyId)
  const accounts = await unitAccounts(db, settings, { asOf: run.billDate, excludeRunId: run.id })
  const units = await billableUnits(db)
  const order = new Map(units.map((u, i) => [u.id, i]))
  const bills = (await db.bill.findMany({ where: { runId } })).sort((a, b) => (order.get(a.unitId) ?? 0) - (order.get(b.unitId) ?? 0))
  const fy = financialYear(run.billDate)

  const issued = await transaction(db, async (tx) => {
    let count = 0
    for (const b of bills) {
      const account = accounts.get(b.unitId)
      const interest = account?.unbilledInterestPaise ?? 0
      const interestPaise = settings.roundBills ? Math.round(interest / 100) * 100 : interest
      const previousBalancePaise = account?.balancePaise ?? 0
      if (b.chargesPaise === 0 && interestPaise === 0 && previousBalancePaise <= 0) {
        await tx.bill.delete({ where: { id: b.id } })
        continue
      }
      const n = await nextNumber(tx, actor.societyId, `bill:${fy}`)
      await tx.bill.update({
        where: { id: b.id },
        data: { number: formatSerial(`${settings.billPrefix}/${fy}`, n, 4, '/'), status: 'ISSUED', interestPaise, previousBalancePaise, totalDuePaise: previousBalancePaise + b.chargesPaise + interestPaise },
      })
      count += 1
    }
    if (count === 0) throw fail('invalid', 'There is nothing to bill: every unit comes to nil')
    await tx.billRun.update({ where: { id: runId }, data: { status: 'ISSUED', issuedAt: new Date() } })
    return count
  }, LONG)
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'billRun', entityId: runId, action: 'issued', newValues: { label: run.label, bills: issued } })
  return issued
}

export async function deleteRun(db: SocietyDb, actor: Actor, runId: string) {
  const run = await draftRun(db, runId)
  await db.billRun.delete({ where: { id: runId } })
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'billRun', entityId: runId, action: 'deleted', oldValues: { label: run.label } })
}

/** The usual due date for a bill date: the society's number of days later. */
export const defaultDueDate = (billDate: Date, dueDays: number) => addDays(dayOf(billDate), dueDays)
