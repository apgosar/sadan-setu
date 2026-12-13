import { route, fail } from '@/lib/route'
import { audit } from '@/lib/audit'
import { transaction } from '@/lib/db'
import { generateUnits, GeneratorSchema } from '@/lib/structure'

/** Add a building (or wing) and lay out its units from the generator's numbers. */
export const POST = route('manage', async ({ db, user, body }) => {
  const spec = await body(GeneratorSchema)
  if (await db.building.findFirst({ where: { name: { equals: spec.name, mode: 'insensitive' } } })) throw fail('conflict', `There is already a building named ${spec.name}`)
  const planned = generateUnits(spec)
  const count = await db.building.count()
  const building = await transaction(db, async (tx) => {
    const b = await tx.building.create({ data: { societyId: user.societyId, name: spec.name, totalFloors: spec.totalFloors, sequence: count } })
    if (planned.length > 0) await tx.unit.createMany({ data: planned.map((u) => ({ ...u, societyId: user.societyId, buildingId: b.id })) })
    return b
  })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'building', entityId: building.id, action: 'created', newValues: { ...spec, units: planned.length } })
  return Response.json({ success: true, data: { ...building, unitCount: planned.length } }, { status: 201 })
})
