import { route } from '@/lib/route'
import { audit } from '@/lib/audit'
import { checkBaseHeads } from '@/lib/billing/head-store'
import { HeadSchema } from '@/lib/billing/heads'

/** Add a bill head. */
export const POST = route('billing', async ({ db, user, body }) => {
  const data = await body(HeadSchema)
  await checkBaseHeads(db, data.baseHeadIds)
  const last = await db.billHead.findFirst({ orderBy: { sequence: 'desc' }, select: { sequence: true } })
  const head = await db.billHead.create({ data: { ...data, rates: data.rates ?? undefined, societyId: user.societyId, sequence: (last?.sequence ?? 0) + 1 } })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'billHead', entityId: head.id, action: 'created', newValues: data })
  return Response.json({ success: true, data: head }, { status: 201 })
})
