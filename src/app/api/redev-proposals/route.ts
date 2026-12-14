import { route } from '@/lib/route'
import { createProposal, ProposalSchema } from '@/lib/redev/proposals'

/** Add a developer's redevelopment proposal. */
export const POST = route('redevelopment', async ({ db, user, body }) => {
  const row = await createProposal(db, { societyId: user.societyId, userId: user.id }, await body(ProposalSchema))
  return Response.json({ success: true, data: { id: row.id } }, { status: 201 })
})
