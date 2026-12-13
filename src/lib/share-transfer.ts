import { z } from 'zod'
import { audit } from '@/lib/audit'
import { transaction, type SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { parseDate } from '@/lib/record-kinds'
import { TRANSFER_REASONS } from '@/lib/status'

/**
 * Changing the names on a share certificate (an endorsement): the transfer is recorded with the old and new names,
 * the certificate shows the new names and the date, and, when asked, the unit's owners follow (owners no longer on
 * the certificate get an end date, new names are added as owners).
 */
const day = z.string().trim().transform((v, ctx) => {
  const d = parseDate(v)
  if (!d) { ctx.addIssue({ code: 'custom', message: 'Enter a valid date' }); return z.NEVER }
  return d
})

export const TransferSchema = z.object({
  toNames: z.array(z.string().trim().min(1)).min(1, 'Enter at least one name'),
  reason: z.enum(TRANSFER_REASONS.map((r) => r.value) as [string, ...string[]], { message: 'Choose the reason for the transfer' }),
  transferDate: day,
  resolutionDate: z.union([z.literal(''), day]).optional().transform((v) => (v ? v : null)),
  transferPremium: z.coerce.number().min(0).optional().default(0),
  notes: z.string().trim().max(2000).optional().default(''),
  updateOwners: z.boolean().optional().default(true),
})
export type TransferInput = z.input<typeof TransferSchema>

const norm = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '')

export async function recordTransfer(db: SocietyDb, actor: { societyId: string; userId: string }, certificateId: string, input: z.output<typeof TransferSchema>) {
  const certificate = await db.shareCertificate.findUnique({ where: { id: certificateId } })
  if (!certificate) throw fail('notFound', 'Share certificate not found')
  if (certificate.status !== 'CURRENT') throw fail('invalid', 'Only a current certificate can be transferred')

  const result = await transaction(db, async (tx) => {
    const transfer = await tx.shareTransfer.create({
      data: {
        societyId: actor.societyId,
        certificateId,
        fromNames: certificate.holderNames,
        toNames: input.toNames,
        reason: input.reason,
        transferDate: input.transferDate,
        resolutionDate: input.resolutionDate,
        transferPremiumPaise: Math.round(input.transferPremium * 100),
        notes: input.notes || null,
        createdById: actor.userId,
      },
    })
    await tx.shareCertificate.update({ where: { id: certificateId }, data: { holderNames: input.toNames, lastUpdatedOn: input.transferDate } })

    if (input.updateOwners) {
      const current = await tx.ownership.findMany({ where: { unitId: certificate.unitId, toDate: null } })
      const keep = new Set(input.toNames.map(norm))
      for (const owner of current) {
        if (!keep.has(norm(owner.name))) await tx.ownership.update({ where: { id: owner.id }, data: { toDate: input.transferDate } })
      }
      const existing = new Set(current.map((o) => norm(o.name)))
      for (const [i, name] of input.toNames.entries()) {
        if (existing.has(norm(name))) {
          const owner = current.find((o) => norm(o.name) === norm(name))!
          await tx.ownership.update({ where: { id: owner.id }, data: { holderOrder: i + 1 } })
        } else {
          await tx.ownership.create({ data: { societyId: actor.societyId, unitId: certificate.unitId, name, holderOrder: i + 1, fromDate: input.transferDate } })
        }
      }
    }
    return transfer
  })

  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'certificate', entityId: certificateId, action: 'transferred', oldValues: { holderNames: certificate.holderNames }, newValues: input })
  return result
}
