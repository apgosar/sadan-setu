import { route } from '@/lib/route'
import { deleteProposal, ProposalSchema, updateProposal } from '@/lib/redev/proposals'

export const PUT = route<{ id: string }>('redevelopment', async ({ db, user, params, body }) => {
  await updateProposal(db, { societyId: user.societyId, userId: user.id }, params.id, await body(ProposalSchema))
  return Response.json({ success: true })
})

export const DELETE = route<{ id: string }>('redevelopment', async ({ db, user, params }) => {
  await deleteProposal(db, { societyId: user.societyId, userId: user.id }, params.id)
  return Response.json({ success: true })
})
