import { route, fail } from '@/lib/route'
import { importStatement } from '@/lib/billing/bank'
import { rateLimitExceeded, uploadRateLimit } from '@/lib/rate-limit'

const MAX_BYTES = 10 * 1024 * 1024

/** Load the bank's statement (Excel or CSV) and match what can be matched for certain. */
export const POST = route('billing', async ({ req, db, user }) => {
  const rl = await uploadRateLimit(req, user.id)
  if (!rl.ok) return rateLimitExceeded(rl.reset)
  const file = (await req.formData()).get('file')
  if (!(file instanceof File) || file.size === 0) throw fail('invalid', 'Choose the bank statement')
  if (file.size > MAX_BYTES) throw fail('invalid', 'The file is larger than 10 MB')
  const data = await importStatement(db, { societyId: user.societyId, userId: user.id }, Buffer.from(await file.arrayBuffer()))
  return Response.json({ success: true, data })
})
