import { route, fail } from '@/lib/route'
import { isRecordKind } from '@/lib/record-kinds'
import { deleteRecord, updateRecord } from '@/lib/records'

type Params = { kind: string; recordId: string }

export const PUT = route<Params>('records', async ({ req, db, user, params }) => {
  if (!isRecordKind(params.kind)) throw fail('notFound')
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') throw fail('invalid', 'The request could not be read')
  const record = await updateRecord(db, { societyId: user.societyId, userId: user.id }, params.kind, params.recordId, body)
  return Response.json({ success: true, data: record })
})

export const DELETE = route<Params>('records', async ({ db, user, params }) => {
  if (!isRecordKind(params.kind)) throw fail('notFound')
  await deleteRecord(db, { societyId: user.societyId, userId: user.id }, params.kind, params.recordId)
  return Response.json({ success: true })
})
