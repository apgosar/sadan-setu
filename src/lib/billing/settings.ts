import { z } from 'zod'
import { RULES_DATED } from './interest'
import { BILLING_CYCLES, dayOf, type BillingCycle } from './periods'

/** The society's billing settings as the form sends them. Client-safe. */
export const BillingSettingsSchema = z.object({
  billingCycle: z.enum(BILLING_CYCLES.map((c) => c.value) as [BillingCycle, ...BillingCycle[]], { message: 'Choose how often bills are made' }),
  billDueDays: z.coerce.number({ message: 'Enter the days to pay' }).int('Enter whole days').min(0, 'The days to pay cannot be negative').max(90, 'Allow at most 90 days to pay'),
  interestCapFrom: z.coerce.date({ message: 'Enter the date the 12% limit starts' }).min(RULES_DATED, 'The 2026 Rules are dated 18 June 2026: the 12% limit cannot start before that').transform(dayOf),
  billPrefix: z.string().trim().min(1, 'Enter the bill number prefix').max(10, 'Keep the prefix to 10 characters').regex(/^[A-Za-z0-9-]+$/, 'Use letters, numbers and - in the prefix'),
  receiptPrefix: z.string().trim().min(1, 'Enter the receipt number prefix').max(10, 'Keep the prefix to 10 characters').regex(/^[A-Za-z0-9-]+$/, 'Use letters, numbers and - in the prefix'),
  roundBills: z.boolean(),
  billNote: z.string().trim().max(600, 'Keep the note to 600 characters').nullable().optional().transform((v) => v || null),
  autoReminders: z.boolean(),
  reminderAfterDays: z.coerce.number({ message: 'Enter the days before the first reminder' }).int('Enter whole days').min(1, 'Wait at least 1 day after the due date').max(90, 'Send the first reminder within 90 days'),
  reminderEveryDays: z.coerce.number({ message: 'Enter the days between reminders' }).int('Enter whole days').min(7, 'Leave at least 7 days between reminders').max(90, 'Remind at least every 90 days'),
  openingBalanceDate: z.union([z.literal(''), z.null(), z.coerce.date()]).optional().transform((v) => (v ? v : null)),
}).refine((s) => s.billPrefix.toUpperCase() !== s.receiptPrefix.toUpperCase(), { message: 'Bills and receipts need different prefixes', path: ['receiptPrefix'] })
export type BillingSettingsInput = z.infer<typeof BillingSettingsSchema>
