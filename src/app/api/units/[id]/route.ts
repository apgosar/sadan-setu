import { z } from 'zod'
import { route, fail } from '@/lib/route'
import { assertOpeningsUnlocked } from '@/lib/accounts/lock'
import { audit } from '@/lib/audit'
import { UnitSchema, unitColumns } from '@/lib/structure'
import { deleteUnit, setUnitInUse } from '@/lib/units'

export const PUT = route<{ id: string }>('records', async ({ db, user, params, body }) => {
  const data = await body(UnitSchema)
  const existing = await db.unit.findUnique({ where: { id: params.id } })
  if (!existing) throw fail('notFound', 'Unit not found')
  if (!(await db.building.findUnique({ where: { id: data.buildingId } }))) throw fail('invalid', 'Choose a building of this society')
  if (unitColumns(data).openingBalancePaise !== existing.openingBalancePaise) await assertOpeningsUnlocked(db, user.societyId)
  const unit = await db.unit.update({ where: { id: params.id }, data: unitColumns(data) })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'unit', entityId: params.id, action: 'updated', oldValues: existing, newValues: unitColumns(data) })
  return Response.json({ success: true, data: unit })
})

/** Take a unit out of use, or back into use. */
export const PATCH = route<{ id: string }>('manage', async ({ db, user, params, body }) => {
  const { isActive } = await body(z.object({ isActive: z.boolean() }))
  await setUnitInUse(db, { societyId: user.societyId, userId: user.id }, params.id, isActive)
  return Response.json({ success: true })
})

export const DELETE = route<{ id: string }>('manage', async ({ db, user, params }) => {
  await deleteUnit(db, { societyId: user.societyId, userId: user.id }, params.id)
  return Response.json({ success: true })
})
