import { route } from '@/lib/route'
import { deleteLetter, LetterSchema, updateLetter } from '@/lib/office/letters'

export const PUT = route<{ id: string }>('office', async ({ db, user, params, body }) => {
  await updateLetter(db, { societyId: user.societyId, userId: user.id }, params.id, await body(LetterSchema))
  return Response.json({ success: true })
})

export const DELETE = route<{ id: string }>('office', async ({ db, user, params }) => {
  await deleteLetter(db, { societyId: user.societyId, userId: user.id }, params.id)
  return Response.json({ success: true })
})
