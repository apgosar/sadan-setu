import { z } from 'zod'
import { PARKING_KINDS } from '@/lib/status'

/** A parking slot of the society: its form schema. Client-safe. */
export const ParkingSlotSchema = z.object({
  code: z.string().trim().min(1, 'Enter the slot number').max(30).transform((v) => v.toUpperCase()),
  location: z.string().trim().max(60).optional().transform((v) => v || null),
  kind: z.enum(PARKING_KINDS.map((k) => k.value) as [string, ...string[]]).default('CAR'),
  covered: z.boolean().default(true),
  notes: z.string().trim().max(500).optional().transform((v) => v || null),
})
export type ParkingSlotInput = z.input<typeof ParkingSlotSchema>
