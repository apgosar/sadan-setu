import { route, fail } from '@/lib/route'
import { isRecordKind } from '@/lib/record-kinds'
import { createRecord } from '@/lib/records'

/** Add an owner, share certificate, nomination, chain agreement, rent agreement, vehicle or parking allotment to a unit. */
export const POST = route<{ id: string; kind: string }>('records', async ({ req, db, user, params }) => {
  if (!isRecordKind(params.kind)) throw fail('notFound')
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') throw fail('invalid', 'The request could not be read')
  const record = await createRecord(db, { societyId: user.societyId, userId: user.id }, params.kind, params.id, body)
  return Response.json({ success: true, data: record }, { status: 201 })
})
