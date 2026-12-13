import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { redact } from '@/lib/redact'
import { logger } from '@/lib/logger'

/**
 * One entry in the society's audit log: who changed what. Called by the routes that change records (lib/records.ts
 * does it for every unit record). A failure to write the entry is logged but never fails the change itself.
 */
export async function audit(entry: {
  societyId: string | null
  userId?: string | null
  entityType: string
  entityId: string
  action: string
  oldValues?: unknown
  newValues?: unknown
}) {
  try {
    await prisma.auditLog.create({
      data: {
        societyId: entry.societyId,
        userId: entry.userId ?? null,
        entityType: entry.entityType,
        entityId: entry.entityId,
        action: entry.action,
        oldValues: entry.oldValues ? (JSON.parse(JSON.stringify(redact(entry.oldValues))) as Prisma.InputJsonValue) : Prisma.JsonNull,
        newValues: entry.newValues ? (JSON.parse(JSON.stringify(redact(entry.newValues))) as Prisma.InputJsonValue) : Prisma.JsonNull,
      },
    })
  } catch (err) {
    logger.error({ err, entityType: entry.entityType, entityId: entry.entityId }, 'Audit log write failed')
  }
}
