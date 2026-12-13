import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { apiError, apiServerError } from '@/lib/api-error'
import { HttpError } from '@/lib/errors'
import { requestLoginOtp } from '@/lib/otp'
import { parseBody } from '@/lib/validate'

/** Send a sign-in code on WhatsApp. Open to anyone (it is the sign-in page); rate limited per number and address. */
export async function POST(req: NextRequest) {
  const parsed = await parseBody(req, z.object({ mobile: z.string().min(1, 'Enter your mobile number') }))
  if (parsed.error) return parsed.error
  try {
    return Response.json({ success: true, data: await requestLoginOtp(parsed.data.mobile, req) })
  } catch (err) {
    if (err instanceof HttpError) return apiError(err.kind, err.message)
    return apiServerError(err, 'POST /api/login/otp')
  }
}
