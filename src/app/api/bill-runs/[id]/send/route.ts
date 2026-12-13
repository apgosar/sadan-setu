import { after } from 'next/server'
import { z } from 'zod'
import { route } from '@/lib/route'
import { logger } from '@/lib/logger'
import { queueRun, sendQueued } from '@/lib/billing/send'

export const maxDuration = 300

/** Send the run's bills on WhatsApp: the answer comes at once, and the bills go out one by one after it. */
export const POST = route<{ id: string }>('billing', async ({ db, user, params, body }) => {
  const { again } = await body(z.object({ again: z.boolean().default(false) }))
  const queued = await queueRun(db, params.id, again)
  if (queued > 0) {
    after(() => sendQueued(db, user.societyId, params.id, user.id).catch((err) => logger.error({ err, runId: params.id }, 'Sending bills stopped')))
  }
  return Response.json({ success: true, data: { queued } })
})
