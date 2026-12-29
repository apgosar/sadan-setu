import { redirect } from 'next/navigation'
import { homePath } from '@/lib/authz'
import { auth } from '@/lib/auth'

export default async function HomePage() {
  const session = await auth()
  redirect(session ? homePath(session.user.role) : '/login')
}
