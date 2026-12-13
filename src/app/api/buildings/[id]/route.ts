import { z } from 'zod'
import { route, fail } from '@/lib/route'
import { audit } from '@/lib/audit'

const BuildingEdit = z.object({
  name: z.string().trim().min(1, 'Enter the building or wing name').max(40),
  totalFloors: z.coerce.number().int().min(0).max(80),
})

export const PUT = route<{ id: string }>('manage', async ({ db, user, params, body }) => {
  const data = await body(BuildingEdit)
  const building = await db.building.update({ where: { id: params.id }, data })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'building', entityId: params.id, action: 'updated', newValues: data })
  return Response.json({ success: true, data: building })
})

/** Only a building whose units have no records yet (just laid out by mistake) can be deleted. */
export const DELETE = route<{ id: string }>('manage', async ({ db, user, params }) => {
  const withRecords = await db.unit.count({
    where: { buildingId: params.id, OR: [{ owners: { some: {} } }, { certificates: { some: {} } }, { rentAgreements: { some: {} } }, { documents: { some: {} } }] },
  })
  if (withRecords > 0) throw fail('conflict', 'This building has units with owners or documents, so it cannot be deleted')
  await db.building.delete({ where: { id: params.id } })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'building', entityId: params.id, action: 'deleted' })
  return Response.json({ success: true })
})
