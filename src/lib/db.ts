import { PrismaClient } from '@prisma/client'
import '@/lib/env' // Validate required environment variables at startup
import { scopedTo } from '@/lib/tenancy'

const prismaClientSingleton = () =>
  new PrismaClient({ log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'] })

type BaseClient = ReturnType<typeof prismaClientSingleton>

const globalForPrisma = globalThis as unknown as { prisma: BaseClient | undefined }

/**
 * The unscoped client. Only for sign-in, the platform pages and code that works across societies (scheduled jobs).
 * Everything that belongs to a society goes through `societyDb(societyId)` instead.
 */
export const prisma = globalForPrisma.prisma ?? prismaClientSingleton()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma

/** A client that sees only one society's rows (see lib/tenancy.ts). Cheap: it shares the connection pool. */
export const societyDb = (societyId: string) => prisma.$extends(scopedTo(societyId))
export type SocietyDb = ReturnType<typeof societyDb>

/** The client handed to a `$transaction(async (tx) => …)` callback of a society-scoped client. */
export type SocietyTx = Parameters<Parameters<SocietyDb['$transaction']>[0]>[0]

/**
 * Writes that must succeed together, inside one society. Use this instead of calling $transaction directly, so the
 * society scope holds for every statement in it.
 */
export function transaction<T>(db: SocietyDb, fn: (tx: SocietyTx) => Promise<T>, options?: { maxWait?: number; timeout?: number }): Promise<T> {
  return db.$transaction(fn, options)
}
