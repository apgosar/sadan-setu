import { route, fail } from '@/lib/route'
import { billingSettings, unitAccounts } from '@/lib/billing/accounts'
import { findDuplicate } from '@/lib/billing/payments'
import { readingConfigured, readPaymentProof, storePaymentProof, suggestUnits } from '@/lib/billing/reading'
import { rateLimitExceeded, readingRateLimit } from '@/lib/rate-limit'

/**
 * A photo of a payment (UPI screenshot, transfer confirmation, cheque): it is stored, read by Gemini when that is set up,
 * and the answer fills in the payment form, with the units that may have paid and any payment already recorded with
 * the same reference. Nothing is recorded yet.
 */
export const POST = route('billing', async ({ req, db, user }) => {
  const rl = await readingRateLimit(req, user.id)
  if (!rl.ok) return rateLimitExceeded(rl.reset)
  const form = await req.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof File)) throw fail('invalid', 'Choose a photo of the payment')
  const proof = await storePaymentProof(user.societyId, file)
  const reading = await readPaymentProof(proof.buffer, proof.mimeType)
  const balances = new Map([...(await unitAccounts(db, await billingSettings(db, user.societyId))).entries()].map(([id, a]) => [id, a.balancePaise]))
  const [suggestions, duplicate] = await Promise.all([
    reading ? suggestUnits(db, reading, balances) : Promise.resolve([]),
    findDuplicate(db, reading?.reference ?? null),
  ])
  return Response.json({
    success: true,
    data: { proofKey: proof.key, proofMimeType: proof.mimeType, reading, readingAvailable: readingConfigured(), suggestions, duplicate },
  })
})
