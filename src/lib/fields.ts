import { z } from 'zod'
import { parseDate } from '@/lib/record-kinds'
import { toPaise } from '@/lib/money'

/** The pieces the office, accounts and member forms are checked with: a blank box is "not given" (null). Client-safe. */

const blank = (v: unknown) => v === '' || v === null || v === undefined
const orNull = (v: unknown) => (blank(v) ? null : v)

/** Text that must be there */
export const needed = (message: string, max = 200) => z.string({ message }).trim().min(1, message).max(max, `Keep it under ${max} characters`)
export const optText = (max = 200) => z.preprocess((v) => (blank(v) ? null : String(v).trim() || null), z.string().max(max, `Keep it under ${max} characters`).nullable())

const day = (message: string) => (v: unknown, ctx: z.RefinementCtx) => {
  const d = v instanceof Date ? v : typeof v === 'string' ? parseDate(v) : null
  if (!d || d.getUTCFullYear() < 1900 || d.getUTCFullYear() > 2200) { ctx.addIssue({ code: 'custom', message }); return z.NEVER }
  return d
}
/** A calendar day (yyyy-mm-dd or dd/mm/yyyy), at UTC midnight */
export const neededDay = (message: string) => z.unknown().transform(day(message))
export const optDay = (message: string) => z.unknown().transform((v, ctx) => (blank(v) ? null : day(message)(v, ctx)))

export const optInt = (message: string, max = 100_000) => z.preprocess(orNull, z.coerce.number({ message }).int(message).min(0, message).max(max, message).nullable())
/** Rupees from a form, as whole paise */
export const neededMoney = (message: string, max = 1e11) => z.preprocess(orNull, z.coerce.number({ message }).positive(message).max(max, message)).transform(toPaise)
export const oneOf = (values: readonly string[], message: string) => z.enum(values as [string, ...string[]], { message })

/** Who is acting, and in which society */
export interface Actor { societyId: string; userId: string }
