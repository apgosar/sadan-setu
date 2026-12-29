import { after } from 'next/server'
import { logger } from '@/lib/logger'
import { route } from '@/lib/route'
import { deleteNotice, NoticeActionSchema, NoticeSchema, publishNotice, sendNotice, updateNotice, withdrawNotice } from '@/lib/member/notices'

export const maxDuration = 300

export const PUT = route<{ id: string }>('office', async ({ db, user, params, body }) => {
  await updateNotice(db, { societyId: user.societyId, userId: user.id }, params.id, await body(NoticeSchema))
  return Response.json({ success: true })
})

/** Publish (the WhatsApp messages go out after the answer), or withdraw */
export const PATCH = route<{ id: string }>('office', async ({ db, user, params, body }) => {
  const input = await body(NoticeActionSchema)
  const actor = { societyId: user.societyId, userId: user.id }
  if (input.action === 'withdraw') {
    await withdrawNotice(db, actor, params.id)
    return Response.json({ success: true })
  }
  const data = await publishNotice(db, actor, params.id, input.whatsapp)
  if (data.queued) after(() => sendNotice(db, user.societyId, params.id).catch((err) => logger.error({ err }, 'Sending a notice stopped')))
  return Response.json({ success: true, data })
})

export const DELETE = route<{ id: string }>('office', async ({ db, user, params }) => {
  await deleteNotice(db, { societyId: user.societyId, userId: user.id }, params.id)
  return Response.json({ success: true })
})
