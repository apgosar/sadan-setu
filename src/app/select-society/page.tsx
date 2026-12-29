import { Building2, Globe } from 'lucide-react'
import { sessionUser } from '@/lib/context'
import { memberSocieties } from '@/lib/member/access'
import { prisma } from '@/lib/db'
import { ROLE_LABELS, normalizeRole } from '@/lib/roles'
import { APP_NAME } from '@/lib/brand'
import { ButtonLink, EmptyState } from '@/components/ui'
import AppLogo from '@/components/layout/AppLogo'
import SocietyPicker from './SocietyPicker'

/** Where someone in several societies (or a platform admin) chooses which one to work in. */
export default async function SelectSocietyPage() {
  const user = await sessionUser()
  const owned = await memberSocieties(user.mobile)
  const memberships = (await prisma.societyMembership.findMany({
    where: { userId: user.id, isActive: true, society: { isActive: true } },
    include: { society: { select: { id: true, name: true, city: true } } },
    orderBy: { society: { name: 'asc' } },
  })).filter((m) => m.role !== 'MEMBER' || owned.includes(m.societyId))
  const choices = memberships.map((m) => ({ id: m.society.id, name: m.society.name, city: m.society.city, role: ROLE_LABELS[normalizeRole(m.role)] }))
  if (user.platform) {
    const all = await prisma.society.findMany({ where: { isActive: true }, orderBy: { name: 'asc' }, select: { id: true, name: true, city: true } })
    for (const s of all) if (!choices.some((c) => c.id === s.id)) choices.push({ ...s, role: ROLE_LABELS.PLATFORM })
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">
          <AppLogo className="auth-logo-icon" />
          <div><div className="auth-logo-name">{APP_NAME}</div><div className="auth-logo-sub">Choose a society</div></div>
        </div>
        {choices.length === 0 ? (
          <EmptyState title={<><Building2 /> No society yet</>}>
            {user.platform ? 'Add the first society to get started.' : 'This number is not on record in any society now. Ask your Secretary.'}
          </EmptyState>
        ) : (
          <SocietyPicker choices={choices} current={user.societyId} />
        )}
        {user.platform && <ButtonLink href="/platform" variant="secondary" block className="mt-4"><Globe /> Manage societies</ButtonLink>}
      </div>
    </div>
  )
}
