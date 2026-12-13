import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/db'
import AppShell from '@/components/layout/AppShell'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth()
  if (!session) redirect('/login')
  const society = session.user.societyId ? await prisma.society.findUnique({ where: { id: session.user.societyId }, select: { name: true } }) : null
  return <AppShell session={session} societyName={society?.name ?? 'Choose a society'}>{children}</AppShell>
}
