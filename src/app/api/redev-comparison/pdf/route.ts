import { route } from '@/lib/route'
import { apiError } from '@/lib/api-error'
import { comparisonPdf, ComparisonRequestSchema } from '@/lib/redev/share'

export const maxDuration = 60

/** The comparison of the chosen proposals as a PDF: ?ids=a,b,c&group=ALL|FLATS|COMMERCIAL */
export const GET = route('view', async ({ req, db, user }) => {
  const q = req.nextUrl.searchParams
  const parsed = ComparisonRequestSchema.safeParse({ ids: (q.get('ids') ?? '').split(',').filter(Boolean), group: q.get('group') ?? undefined })
  if (!parsed.success) return apiError('invalid', parsed.error.issues[0]?.message)
  const { pdf, fileName } = await comparisonPdf(db, user.societyId, parsed.data.ids, parsed.data.group)
  return new Response(new Uint8Array(pdf), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${fileName}"`, 'Cache-Control': 'private, no-store' },
  })
})
