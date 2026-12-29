import { route } from '@/lib/route'
import { BooksSchema, setBooksStart } from '@/lib/accounts/manage'

/** The first day of the books; the first time, it makes the usual accounts */
export const PUT = route('accounts', async ({ db, user, body }) => {
  await setBooksStart(db, { societyId: user.societyId, userId: user.id }, (await body(BooksSchema)).booksStartDate)
  return Response.json({ success: true })
})
