import { z } from 'zod'
import { auth, unstable_update } from '@/lib/auth'
import { apiError } from '@/lib/api-error'
import { parseBody } from '@/lib/validate'

/** Switch the society the signed-in person is working in. The session checks the membership itself (lib/auth.ts). */
export async function POST(req: Request) {
  const session = await auth()
  if (!session?.user) return apiError('unauthorized')
  const parsed = await parseBody(req, z.object({ societyId: z.string().min(1) }))
  if (parsed.error) return parsed.error
  const updated = await unstable_update({ societyId: parsed.data.societyId } as never)
  if (updated?.user?.societyId !== parsed.data.societyId) return apiError('forbidden', 'You are not an office bearer of that society')
  return Response.json({ success: true })
}
