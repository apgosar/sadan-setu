import { route, fail } from '@/lib/route'
import { audit } from '@/lib/audit'
import { ParkingSlotSchema } from '@/lib/parking'

export const PUT = route<{ id: string }>('manage', async ({ db, user, params, body }) => {
  const data = await body(ParkingSlotSchema)
  const old = await db.parkingSlot.findUnique({ where: { id: params.id } })
  if (!old) throw fail('notFound', 'Parking slot not found')
  const slot = await db.parkingSlot.update({ where: { id: params.id }, data })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'parkingSlot', entityId: params.id, action: 'updated', oldValues: old, newValues: data })
  return Response.json({ success: true, data: slot })
})

export const DELETE = route<{ id: string }>('manage', async ({ db, user, params }) => {
  const old = await db.parkingSlot.delete({ where: { id: params.id } })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'parkingSlot', entityId: params.id, action: 'deleted', oldValues: old })
  return Response.json({ success: true })
})
