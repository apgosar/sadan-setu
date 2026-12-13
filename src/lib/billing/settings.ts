import { z } from 'zod'
import { BILLING_CYCLES, type BillingCycle } from './periods'

/** The society's billing settings as the form sends them. Client-safe. */
export const BillingSettingsSchema = z.object({
  billingCycle: z.enum(BILLING_CYCLES.map((c) => c.value) as [BillingCycle, ...BillingCycle[]], { message: 'Choose how often bills are made' }),
  billDueDays: z.coerce.number({ message: 'Enter the days to pay' }).int('Enter whole days').min(0, 'The days to pay cannot be negative').max(90, 'Allow at most 90 days to pay'),
  interestRatePercent: z.coerce.number({ message: 'Enter the interest rate' }).min(0, 'The interest rate cannot be negative').max(21, 'The model bye-laws allow at most 21% a year'),
  interestGraceDays: z.coerce.number({ message: 'Enter the grace days' }).int('Enter whole days').min(0, 'The grace days cannot be negative').max(90, 'Allow at most 90 grace days'),
  billPrefix: z.string().trim().min(1, 'Enter the bill number prefix').max(10, 'Keep the prefix to 10 characters').regex(/^[A-Za-z0-9-]+$/, 'Use letters, numbers and - in the prefix'),
  receiptPrefix: z.string().trim().min(1, 'Enter the receipt number prefix').max(10, 'Keep the prefix to 10 characters').regex(/^[A-Za-z0-9-]+$/, 'Use letters, numbers and - in the prefix'),
  roundBills: z.boolean(),
  billNote: z.string().trim().max(600, 'Keep the note to 600 characters').nullable().optional().transform((v) => v || null),
  openingBalanceDate: z.union([z.literal(''), z.null(), z.coerce.date()]).optional().transform((v) => (v ? v : null)),
}).refine((s) => s.billPrefix.toUpperCase() !== s.receiptPrefix.toUpperCase(), { message: 'Bills and receipts need different prefixes', path: ['receiptPrefix'] })
export type BillingSettingsInput = z.infer<typeof BillingSettingsSchema>
