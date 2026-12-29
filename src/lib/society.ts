import { z } from 'zod'
import { normalizePhone, PHONE_ERROR } from '@/lib/phone'
import { parseDate } from '@/lib/record-kinds'
import { isUpiId } from '@/lib/billing/upi'
import { SOCIETY_ROLES } from '@/lib/roles'

/** The society's own details, and the people who run it. Client-safe schemas. */

const text = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null)

export const SocietySchema = z.object({
  name: z.string().trim().min(2, 'Enter the society name').max(160),
  registrationNumber: text(80),
  registrationDate: z.string().optional().transform((v, ctx) => {
    if (!v) return null
    const d = parseDate(v)
    if (!d) { ctx.addIssue({ code: 'custom', message: 'Enter a valid registration date' }); return z.NEVER }
    return d
  }),
  address: z.string().trim().min(5, 'Enter the address').max(400),
  city: z.string().trim().min(2, 'Enter the city').max(60),
  state: z.string().trim().min(2).max(60).default('Maharashtra'),
  pincode: z.string().trim().optional().transform((v) => v || null).refine((v) => !v || /^\d{6}$/.test(v), 'Pincode must be 6 digits'),
  pan: z.string().trim().toUpperCase().optional().transform((v) => v || null).refine((v) => !v || /^[A-Z]{5}\d{4}[A-Z]$/.test(v), 'PAN is not valid'),
  gstin: z.string().trim().toUpperCase().optional().transform((v) => v || null).refine((v) => !v || /^\d{2}[A-Z0-9]{13}$/.test(v), 'GSTIN is not valid'),
  email: z.union([z.literal(''), z.email('Enter a valid email')]).optional().transform((v) => v || null),
  contactNumbers: text(200),
  bankName: text(80),
  bankAccountName: text(120),
  bankAccountNumber: text(30),
  bankIfsc: z.string().trim().toUpperCase().optional().transform((v) => v || null).refine((v) => !v || /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v), 'IFSC is not valid'),
  upiId: text(80).refine((v) => !v || isUpiId(v), 'UPI ID is not valid. It looks like name@bank'),
})
export type SocietyInput = z.input<typeof SocietySchema>

/** Short code for numbering ("Green Heights CHS" -> "GHC"), made unique by the caller. */
export function societyCode(name: string): string {
  const letters = name.split(/\s+/).map((w) => w.match(/[A-Za-z0-9]/)?.[0] ?? '').join('').toUpperCase().slice(0, 5)
  return letters || 'SOC'
}

export const mobileField = z.string().transform((v, ctx) => {
  const p = normalizePhone(v)
  if (!p.ok || !p.value) { ctx.addIssue({ code: 'custom', message: PHONE_ERROR }); return z.NEVER }
  return p.value
})

export const OfficeBearerSchema = z.object({
  name: z.string().trim().min(2, 'Enter the name').max(120),
  mobile: mobileField,
  email: z.union([z.literal(''), z.email('Enter a valid email')]).optional().transform((v) => (v ? v.toLowerCase() : null)),
  role: z.enum(SOCIETY_ROLES, { message: 'Choose a role' }),
  designation: text(60),
  isActive: z.boolean().default(true),
})
export type OfficeBearerInput = z.input<typeof OfficeBearerSchema>

export const NewSocietySchema = z.object({
  society: SocietySchema,
  firstBearer: OfficeBearerSchema,
})
