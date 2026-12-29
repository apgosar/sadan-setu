import { after } from 'next/server'
import { apiError } from '@/lib/api-error'
import { runAutomaticReminders } from '@/lib/billing/reminders'
import { isCronRequest } from '@/lib/internal-auth'
import { logger } from '@/lib/logger'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

/** The daily job, called each morning by Cloud Scheduler with the CRON_SECRET (docs/DEPLOYMENT_GCP.md): dues reminders. */
export async function POST(req: Request) {
  if (!isCronRequest(req)) return apiError('unauthorized')
  after(async () => {
    try {
      logger.info(await runAutomaticReminders(), 'Daily job done')
    } catch (err) {
      logger.error({ err }, 'Daily job failed')
    }
  })
  return Response.json({ success: true })
}
