import { route } from '@/lib/route'
import { audit } from '@/lib/audit'
import { prisma } from '@/lib/db'
import { SocietySchema } from '@/lib/society'

/** Change the society's own details (name, registration, address, bank details printed on bills). */
export const PUT = route('manage', async ({ user, body }) => {
  const data = await body(SocietySchema)
  const old = await prisma.society.findUnique({ where: { id: user.societyId } })
  const society = await prisma.society.update({ where: { id: user.societyId }, data })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'society', entityId: user.societyId, action: 'updated', oldValues: old, newValues: data })
  return Response.json({ success: true, data: society })
})
