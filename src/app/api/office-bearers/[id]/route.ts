import { route } from '@/lib/route'
import { OfficeBearerSchema } from '@/lib/society'
import { removeOfficeBearer, updateOfficeBearer } from '@/lib/office-bearers'

export const PUT = route<{ id: string }>('manage', async ({ db, user, params, body }) => {
  const data = await body(OfficeBearerSchema)
  const membership = await updateOfficeBearer(db, user, params.id, data)
  return Response.json({ success: true, data: membership })
})

export const DELETE = route<{ id: string }>('manage', async ({ db, user, params }) => {
  await removeOfficeBearer(db, user, params.id)
  return Response.json({ success: true })
})
