import { route } from '@/lib/route'
import { audit } from '@/lib/audit'
import { ParkingSlotSchema } from '@/lib/parking'

export const PUT = route<{ id: string }>('manage', async ({ db, user, params, body }) => {
  const data = await body(ParkingSlotSchema)
  const slot = await db.parkingSlot.update({ where: { id: params.id }, data })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'parkingSlot', entityId: params.id, action: 'updated', newValues: data })
  return Response.json({ success: true, data: slot })
})

export const DELETE = route<{ id: string }>('manage', async ({ db, user, params }) => {
  await db.parkingSlot.delete({ where: { id: params.id } })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'parkingSlot', entityId: params.id, action: 'deleted' })
  return Response.json({ success: true })
})
