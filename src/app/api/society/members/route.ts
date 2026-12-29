import { z } from 'zod'
import { audit } from '@/lib/audit'
import { prisma } from '@/lib/db'
import { route } from '@/lib/route'

/** Let members sign in, or stop it (their sessions end within a minute) */
export const PUT = route('manage', async ({ user, body }) => {
  const { memberLoginOn } = await body(z.object({ memberLoginOn: z.boolean() }))
  const old = await prisma.society.findUniqueOrThrow({ where: { id: user.societyId }, select: { memberLoginOn: true } })
  await prisma.society.update({ where: { id: user.societyId }, data: { memberLoginOn } })
  await audit({ societyId: user.societyId, userId: user.id, entityType: 'memberLogin', entityId: user.societyId, action: 'updated', oldValues: old, newValues: { memberLoginOn } })
  return Response.json({ success: true })
})
