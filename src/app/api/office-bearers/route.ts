import { route } from '@/lib/route'
import { OfficeBearerSchema } from '@/lib/society'
import { addOfficeBearer } from '@/lib/office-bearers'

/** Give someone a role in this society. A person new to the app gets an account they sign in to with a WhatsApp code. */
export const POST = route('manage', async ({ user, body }) => {
  const data = await body(OfficeBearerSchema)
  const membership = await addOfficeBearer(user.societyId, user.id, data)
  return Response.json({ success: true, data: membership }, { status: 201 })
})
