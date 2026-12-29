import { Prisma } from '@prisma/client'

/**
 * Keeping each society's data apart.
 *
 * Every model listed here has a `societyId`. `scopedTo(societyId)` is a Prisma extension that adds that society to
 * every query on those models: reads, counts and bulk writes only see its rows, `findUnique` / `update` / `delete`
 * by id fail for another society's row as if it did not exist, and creates are stamped with it whatever the caller
 * passed. Screens and routes use the scoped client (`societyDb` in lib/db.ts, `ctx.db` in a route); the plain
 * client is for sign-in and the platform pages only.
 *
 * Nested writes through a relation (`unit.update({ data: { owners: { create: … } } })`) are not scoped by this
 * extension: write such rows with their own model's create instead.
 */
export const SOCIETY_MODELS = [
  'Building', 'Unit', 'Ownership', 'ShareCertificate', 'ShareTransfer', 'Nomination', 'ChainAgreement',
  'RentAgreement', 'ParkingSlot', 'ParkingAllotment', 'Vehicle', 'Document', 'SocietyMembership',
  'BillHead', 'BillRun', 'Bill', 'BillLine', 'Payment', 'InterestRate', 'PaymentReminder', 'BankEntry', 'RedevProposal', 'Deadline', 'Letter', 'Meeting', 'MeetingItem', 'Account', 'Voucher', 'VoucherLine', 'AuditPoint', 'RedevStep', 'RedevConsent', 'Notice', 'NoticeDelivery', 'Complaint', 'ComplaintUpdate', 'AuditLog',
] as const

const SCOPED = new Set<string>(SOCIETY_MODELS)

const WHERE_OPS = new Set([
  'findUnique', 'findUniqueOrThrow', 'findFirst', 'findFirstOrThrow', 'findMany', 'count', 'aggregate', 'groupBy',
  'update', 'updateMany', 'delete', 'deleteMany',
])

type Args = Record<string, unknown> & { where?: Record<string, unknown>; data?: unknown; create?: unknown }

/** The arguments of one operation with the society added. Exported for the tests. */
export function scopeArgs(operation: string, args: Args, societyId: string): Args {
  const next: Args = { ...args }
  if (WHERE_OPS.has(operation) || operation === 'upsert') next.where = { ...(args.where ?? {}), societyId }
  if (operation === 'create') next.data = { ...(args.data as object), societyId }
  if (operation === 'createMany' || operation === 'createManyAndReturn') {
    const rows = Array.isArray(args.data) ? args.data : [args.data]
    next.data = rows.map((row) => ({ ...(row as object), societyId }))
  }
  if (operation === 'upsert') next.create = { ...(args.create as object), societyId }
  return next
}

export const scopedTo = (societyId: string) =>
  Prisma.defineExtension({
    name: 'SocietyScope',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!SCOPED.has(model)) return query(args)
          return query(scopeArgs(operation, args as Args, societyId) as typeof args)
        },
      },
    },
  })
