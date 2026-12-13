import { route } from '@/lib/route'
import { NewSocietySchema } from '@/lib/society'
import { createSociety } from '@/lib/office-bearers'

/** Platform admin: add a society and its first office bearer (who then adds the rest). */
export const POST = route('platform', async ({ user, body }) => {
  const data = await body(NewSocietySchema)
  const society = await createSociety(user.id, data)
  return Response.json({ success: true, data: society }, { status: 201 })
})
