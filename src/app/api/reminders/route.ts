import { after } from 'next/server'
import { route } from '@/lib/route'
import { logger } from '@/lib/logger'
import { queueReminders, ReminderSchema, sendReminders } from '@/lib/billing/reminders'

export const maxDuration = 300

/** Remind units of their unpaid dues on WhatsApp: the answer comes at once, and the messages go out after it. */
export const POST = route('billing', async ({ db, user, body }) => {
  const { unitIds } = await body(ReminderSchema)
  const { ids, noMobile, skipped } = await queueReminders(db, { societyId: user.societyId, userId: user.id }, unitIds)
  after(() => sendReminders(db, user.societyId, ids).catch((err) => logger.error({ err }, 'Sending reminders stopped')))
  return Response.json({ success: true, data: { queued: ids.length, noMobile, skipped } })
})
