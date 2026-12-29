import { z } from 'zod'
import { route, fail } from '@/lib/route'
import { audit } from '@/lib/audit'
import { deleteBuilding } from '@/lib/units'

const BuildingEdit = z.object({
  name: z.string().trim().min(1, 'Enter the building or wing name').max(40),
  totalFloors: z.coerce.number().int().min(0).max(80),
})

export const PUT = route<{ id: string }>('manage', async ({ db, user, params, body }) => {
  const data = await body(BuildingEdit)
  const old = await db.building.findUnique({ where: { id: params.id }, select: { name: true, totalFloors: true } })
  if (!old) throw fail('notFound', 'Building not found')
  const building = await db.building.update({ where: { id: params.id }, data })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'building', entityId: params.id, action: 'updated', oldValues: old, newValues: data })
  return Response.json({ success: true, data: building })
})

/** Only a building whose units have no records yet (just laid out by mistake) can be deleted. */
export const DELETE = route<{ id: string }>('manage', async ({ db, user, params }) => {
  await deleteBuilding(db, { societyId: user.societyId, userId: user.id }, params.id)
  return Response.json({ success: true })
})
