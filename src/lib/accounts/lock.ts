import type { SocietyDb, SocietyTx } from '@/lib/db'
import { fail } from '@/lib/errors'
import { formatDate } from '@/lib/format'

/** A year that is audited is locked: nothing dated in it is added, changed or taken back. */
export async function assertUnlocked(db: SocietyDb, societyId: string, ...dates: Date[]) {
  const { booksLockedTo } = await db.society.findUniqueOrThrow({ where: { id: societyId }, select: { booksLockedTo: true } })
  if (booksLockedTo && dates.some((d) => d <= booksLockedTo)) throw fail('conflict', `The accounts are locked up to ${formatDate(booksLockedTo)}. Use a later date`)
}

/** Balances from before the books start (dues brought forward, opening balances) are fixed once anything is locked */
export async function assertOpeningsUnlocked(db: Pick<SocietyDb, 'society'> | SocietyTx, societyId: string) {
  const { booksLockedTo } = await db.society.findUniqueOrThrow({ where: { id: societyId }, select: { booksLockedTo: true } })
  if (booksLockedTo) throw fail('conflict', `The accounts are locked up to ${formatDate(booksLockedTo)}, so opening balances cannot change`)
}
