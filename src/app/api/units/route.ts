import { route, fail } from '@/lib/route'
import { assertOpeningsUnlocked } from '@/lib/accounts/lock'
import { audit } from '@/lib/audit'
import { UnitSchema, unitColumns } from '@/lib/structure'

/** Add one unit to a building. */
export const POST = route('manage', async ({ db, user, body }) => {
  const data = await body(UnitSchema)
  if (!(await db.building.findUnique({ where: { id: data.buildingId } }))) throw fail('invalid', 'Choose a building of this society')
  if (unitColumns(data).openingBalancePaise) await assertOpeningsUnlocked(db, user.societyId)
  const unit = await db.unit.create({ data: { ...unitColumns(data), societyId: user.societyId } })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'unit', entityId: unit.id, action: 'created', newValues: data })
  return Response.json({ success: true, data: unit }, { status: 201 })
})
