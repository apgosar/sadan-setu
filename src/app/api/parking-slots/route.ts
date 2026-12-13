import { route } from '@/lib/route'
import { audit } from '@/lib/audit'
import { ParkingSlotSchema } from '@/lib/parking'

export const POST = route('manage', async ({ db, user, body }) => {
  const data = await body(ParkingSlotSchema)
  const slot = await db.parkingSlot.create({ data: { ...data, societyId: user.societyId } })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'parkingSlot', entityId: slot.id, action: 'created', newValues: data })
  return Response.json({ success: true, data: slot }, { status: 201 })
})
