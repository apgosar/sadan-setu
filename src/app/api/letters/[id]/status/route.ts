import { route } from '@/lib/route'
import { actOnLetter, LetterActionSchema } from '@/lib/office/letters'

/** Issue the draft (it gets its number), or cancel an issued letter */
export const POST = route<{ id: string }>('office', async ({ db, user, params, body }) => {
  await actOnLetter(db, { societyId: user.societyId, userId: user.id }, params.id, await body(LetterActionSchema))
  return Response.json({ success: true })
})
