import { route, fail } from '@/lib/route'
import { audit } from '@/lib/audit'
import { UnitSchema, unitColumns } from '@/lib/structure'

export const PUT = route<{ id: string }>('records', async ({ db, user, params, body }) => {
  const data = await body(UnitSchema)
  const existing = await db.unit.findUnique({ where: { id: params.id } })
  if (!existing) throw fail('notFound', 'Unit not found')
  if (!(await db.building.findUnique({ where: { id: data.buildingId } }))) throw fail('invalid', 'Choose a building of this society')
  const unit = await db.unit.update({ where: { id: params.id }, data: unitColumns(data) })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'unit', entityId: params.id, action: 'updated', oldValues: existing, newValues: data })
  return Response.json({ success: true, data: unit })
})

export const DELETE = route<{ id: string }>('manage', async ({ db, user, params }) => {
  const existing = await db.unit.findUnique({ where: { id: params.id } })
  if (!existing) throw fail('notFound', 'Unit not found')
  await db.unit.delete({ where: { id: params.id } })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'unit', entityId: params.id, action: 'deleted', oldValues: existing })
  return Response.json({ success: true })
})
