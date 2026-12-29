import { route } from '@/lib/route'
import { createLetter, NewLetterSchema } from '@/lib/office/letters'

/** A draft of one of the standard letters, filled in from the unit's records */
export const POST = route('office', async ({ db, user, body }) => {
  const letter = await createLetter(db, { societyId: user.societyId, userId: user.id }, await body(NewLetterSchema))
  return Response.json({ success: true, data: { id: letter.id } }, { status: 201 })
})
