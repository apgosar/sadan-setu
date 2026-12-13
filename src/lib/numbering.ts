import type { SocietyTx } from '@/lib/db'

/**
 * Running numbers (bills, receipts): PREFIX-0001, counted per society and per key.
 *
 * The next number comes from a counter row (number_sequences) that is incremented INSIDE the transaction that creates
 * the record. Two requests at the same moment queue on that row, so they can never get the same number, and a
 * rolled-back request does not burn one.
 */
export async function nextNumber(tx: SocietyTx, societyId: string, key: string): Promise<number> {
  const k = `${societyId}:${key}`
  await tx.$executeRaw`INSERT INTO number_sequences ("key", "value") VALUES (${k}, 0) ON CONFLICT ("key") DO NOTHING`
  const rows = await tx.$queryRaw<{ value: number }[]>`UPDATE number_sequences SET "value" = "value" + 1 WHERE "key" = ${k} RETURNING "value"`
  return rows[0].value
}

export const formatSerial = (prefix: string, n: number, width = 4, separator = '-') => `${prefix}${separator}${String(n).padStart(width, '0')}`
