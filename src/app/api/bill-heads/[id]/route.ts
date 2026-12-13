import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { route, fail } from '@/lib/route'
import { audit } from '@/lib/audit'
import { checkBaseHeads } from '@/lib/billing/head-store'
import { HeadSchema } from '@/lib/billing/heads'

type Params = { id: string }

export const PUT = route<Params>('billing', async ({ db, user, params, body }) => {
  const existing = await db.billHead.findUnique({ where: { id: params.id } })
  if (!existing) throw fail('notFound', 'Bill head not found')
  const data = await body(HeadSchema)
  if (data.baseHeadIds.includes(params.id)) throw fail('invalid', 'A head cannot be a percentage of itself')
  await checkBaseHeads(db, data.baseHeadIds)
  const head = await db.billHead.update({ where: { id: params.id }, data: { ...data, rates: data.rates ?? Prisma.DbNull } })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'billHead', entityId: head.id, action: 'updated', oldValues: existing, newValues: data })
  return Response.json({ success: true, data: head })
})

/** Move a head up or down the bill. */
export const PATCH = route<Params>('billing', async ({ db, params, body }) => {
  const { direction } = await body(z.object({ direction: z.enum(['up', 'down']) }))
  const heads = await db.billHead.findMany({ orderBy: [{ sequence: 'asc' }, { createdAt: 'asc' }], select: { id: true } })
  const i = heads.findIndex((h) => h.id === params.id)
  if (i < 0) throw fail('notFound', 'Bill head not found')
  const j = direction === 'up' ? i - 1 : i + 1
  if (j >= 0 && j < heads.length) [heads[i], heads[j]] = [heads[j], heads[i]]
  await db.$transaction(heads.map((h, k) => db.billHead.update({ where: { id: h.id }, data: { sequence: k + 1 } })))
  return Response.json({ success: true })
})

/** A head that is on issued bills is switched off rather than deleted, so old bills keep their lines. */
export const DELETE = route<Params>('billing', async ({ db, user, params }) => {
  const head = await db.billHead.findUnique({ where: { id: params.id } })
  if (!head) throw fail('notFound', 'Bill head not found')
  const used = await db.billLine.count({ where: { headId: params.id, bill: { status: 'ISSUED' } } })
  if (used > 0) {
    await db.billHead.update({ where: { id: params.id }, data: { isActive: false } })
  } else {
    await db.billHead.delete({ where: { id: params.id } })
  }
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'billHead', entityId: params.id, action: used > 0 ? 'switched off' : 'deleted', oldValues: { name: head.name } })
  return Response.json({ success: true, data: { switchedOff: used > 0 } })
})
