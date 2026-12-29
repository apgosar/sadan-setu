import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { logger } from '@/lib/logger'
import { APP_VERSION, BUILD_SHA } from '@/lib/version'

// Answered fresh every time: a cached "ok" would hide a database that has gone away
export const dynamic = 'force-dynamic'

/**
 * GET /api/health: for the container health check, Cloud Run and the deploy script. Public on purpose (no sign-in,
 * see proxy.ts): it says only whether the database answers and which build is running.
 */
export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`
    return NextResponse.json({ status: 'ok', version: APP_VERSION, build: BUILD_SHA || null })
  } catch (err) {
    logger.error({ err }, 'Health check: the database did not answer')
    return NextResponse.json({ status: 'error', message: 'Database unavailable' }, { status: 503 })
  }
}
