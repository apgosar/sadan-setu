import type { SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'

/** The heads a percentage head is worked out from must be this society's, and not percentages themselves. */
export async function checkBaseHeads(db: SocietyDb, ids: string[]) {
  if (ids.length === 0) return
  const heads = await db.billHead.findMany({ where: { id: { in: ids } }, select: { method: true } })
  if (heads.length !== new Set(ids).size) throw fail('invalid', 'Choose bill heads of this society')
  if (heads.some((h) => h.method === 'PERCENT_OF_HEADS')) throw fail('invalid', 'A percentage cannot be of another percentage head')
}
