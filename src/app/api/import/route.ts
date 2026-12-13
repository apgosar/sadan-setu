import { route, fail } from '@/lib/route'
import { checkImport, runImport } from '@/lib/import'
import { rateLimitExceeded, uploadRateLimit } from '@/lib/rate-limit'

const MAX_BYTES = 10 * 1024 * 1024

/** Check (?mode=preview) or import (?mode=import) an Excel sheet of units. The import re-checks the file itself. */
export const POST = route('manage', async ({ req, db, user }) => {
  const rl = await uploadRateLimit(req, user.id)
  if (!rl.ok) return rateLimitExceeded(rl.reset)
  const file = (await req.formData()).get('file')
  if (!(file instanceof File) || file.size === 0) throw fail('invalid', 'Choose the Excel file')
  if (file.size > MAX_BYTES) throw fail('invalid', 'The file is larger than 10 MB')
  const check = await checkImport(Buffer.from(await file.arrayBuffer()))
  if (req.nextUrl.searchParams.get('mode') !== 'import') {
    return Response.json({ success: true, data: { units: check.rows.length, buildings: check.buildings, problems: check.problems.slice(0, 200), problemCount: check.problems.length } })
  }
  const result = await runImport(db, { societyId: user.societyId, userId: user.id }, check)
  return Response.json({ success: true, data: result })
})
