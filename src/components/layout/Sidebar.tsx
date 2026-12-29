'use client'

import { Building, Building2, CalendarClock, Car, ChartColumn, ClipboardCheck, ClipboardList, Globe, History, IndianRupee, Landmark, LayoutDashboard, Mail, Megaphone, MessageSquareWarning, NotebookPen, Presentation, ReceiptIndianRupee, Scale, Settings, Upload, UserRound, Users, Wallet } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { canAccessPath, homePath } from '@/lib/authz'
import { useNav } from '@/components/layout/AppShell'
import AppLogo from '@/components/layout/AppLogo'
import { cn } from '@/components/ui/cn'
import { trAny, type Lang } from '@/lib/i18n'
import { activeNavHref } from '@/lib/nav'
import { APP_NAME } from '@/lib/brand'

const NAV_ITEMS = [
  {
    section: 'Overview',
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/buildings', label: 'Building View', icon: Building2 },
    ],
  },
  {
    section: 'Register',
    items: [
      { href: '/units', label: 'All Units', icon: ClipboardList },
      { href: '/parking', label: 'Parking', icon: Car },
    ],
  },
  {
    section: 'Billing',
    items: [
      { href: '/billing', label: 'Bills', icon: ReceiptIndianRupee },
      { href: '/payments', label: 'Payments', icon: Wallet },
      { href: '/dues', label: 'Dues', icon: IndianRupee },
      { href: '/bank', label: 'Bank Statement', icon: Landmark },
      { href: '/reports', label: 'Reports', icon: ChartColumn },
    ],
  },
  {
    section: 'Accounts',
    items: [
      { href: '/accounts', label: 'Accounts', icon: Scale },
      { href: '/vouchers', label: 'Vouchers', icon: NotebookPen },
      { href: '/audit', label: 'Audit', icon: ClipboardCheck },
    ],
  },
  {
    section: 'Office',
    items: [
      { href: '/deadlines', label: 'Deadlines', icon: CalendarClock },
      { href: '/meetings', label: 'Meetings', icon: Presentation },
      { href: '/letters', label: 'Letters', icon: Mail },
      { href: '/notices', label: 'Notices', icon: Megaphone },
      { href: '/complaints', label: 'Complaints', icon: MessageSquareWarning },
    ],
  },
  {
    section: 'Redevelopment',
    items: [
      { href: '/redevelopment', label: 'Proposals', icon: Building },
    ],
  },
  {
    section: 'Society',
    items: [
      { href: '/setup', label: 'Society Setup', icon: Settings },
      { href: '/import', label: 'Import from Excel', icon: Upload },
      { href: '/office-bearers', label: 'Office Bearers', icon: Users },
      { href: '/history', label: 'Change History', icon: History },
    ],
  },
  {
    section: 'My society',
    items: [
      { href: '/my', label: 'My account', icon: UserRound },
      { href: '/my/notices', label: 'Notices', icon: Megaphone },
      { href: '/my/complaints', label: 'Complaints', icon: MessageSquareWarning },
    ],
  },
  {
    section: 'Platform',
    items: [{ href: '/platform', label: 'All Societies', icon: Globe }],
  },
]

export default function Sidebar({ societyName, lang }: { societyName: string; lang: Lang }) {
  const pathname = usePathname()
  const { data: session } = useSession()
  const { open, close } = useNav()
  const role = session?.user?.role
  const platform = !!session?.user?.platform
  // Office bearers reach their own notices and complaints from the tabs of My account; members' menu is in their language
  const member = homePath(role) === '/my'
  const text = (label: string) => (member ? trAny(lang, label) : label)

  const visibleNavItems = NAV_ITEMS.map((section) => ({
    ...section,
    items: section.items.filter((i) => (i.href.startsWith('/platform') ? platform : i.href.startsWith('/my/') ? member : canAccessPath(role, i.href))),
  })).filter((section) => section.items.length > 0)

  const activeHref = activeNavHref(pathname, visibleNavItems.flatMap((s) => s.items.map((i) => i.href)))

  return (
    <>
      <div className={cn('mobile-overlay', open && 'open')} onClick={close} aria-hidden="true" />
      <aside className={cn('sidebar', open && 'open')} aria-label="Main navigation">
        <Link href={homePath(role)} className="sidebar-logo" onClick={close} title={APP_NAME}>
          <AppLogo className="sidebar-logo-icon" />
          <div className="sidebar-logo-text">
            {APP_NAME}
            <span className="sidebar-logo-sub">{societyName}</span>
          </div>
        </Link>

        <nav className="sidebar-nav">
          {visibleNavItems.map((section) => (
            <div key={section.section}>
              <div className="nav-section-label">{text(section.section)}</div>
              {section.items.map((item) => {
                const isActive = item.href === activeHref
                return (
                  <Link key={item.href} href={item.href} className={cn('nav-item', isActive && 'active')} onClick={close} title={text(item.label)} aria-current={isActive ? 'page' : undefined}>
                    <span className="nav-item-icon" aria-hidden="true"><item.icon /></span>
                    <span>{text(item.label)}</span>
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>
      </aside>
    </>
  )
}
