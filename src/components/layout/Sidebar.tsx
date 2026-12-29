'use client'

import { Building, Building2, CalendarClock, Car, ChartColumn, ClipboardCheck, ClipboardList, Globe, History, IndianRupee, Landmark, LayoutDashboard, Mail, NotebookPen, Presentation, ReceiptIndianRupee, Scale, Settings, Upload, Users, Wallet } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { canAccessPath } from '@/lib/authz'
import { useNav } from '@/components/layout/AppShell'
import AppLogo from '@/components/layout/AppLogo'
import { cn } from '@/components/ui/cn'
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
    section: 'Platform',
    items: [{ href: '/platform', label: 'All Societies', icon: Globe }],
  },
]

export default function Sidebar({ societyName }: { societyName: string }) {
  const pathname = usePathname()
  const { data: session } = useSession()
  const { open, close } = useNav()
  const role = session?.user?.role
  const platform = !!session?.user?.platform

  const visibleNavItems = NAV_ITEMS.map((section) => ({
    ...section,
    items: section.items.filter((i) => (i.href.startsWith('/platform') ? platform : canAccessPath(role, i.href))),
  })).filter((section) => section.items.length > 0)

  const activeHref = activeNavHref(pathname, visibleNavItems.flatMap((s) => s.items.map((i) => i.href)))

  return (
    <>
      <div className={cn('mobile-overlay', open && 'open')} onClick={close} aria-hidden="true" />
      <aside className={cn('sidebar', open && 'open')} aria-label="Main navigation">
        <Link href="/dashboard" className="sidebar-logo" onClick={close} title={APP_NAME}>
          <AppLogo className="sidebar-logo-icon" />
          <div className="sidebar-logo-text">
            {APP_NAME}
            <span className="sidebar-logo-sub">{societyName}</span>
          </div>
        </Link>

        <nav className="sidebar-nav">
          {visibleNavItems.map((section) => (
            <div key={section.section}>
              <div className="nav-section-label">{section.section}</div>
              {section.items.map((item) => {
                const isActive = item.href === activeHref
                return (
                  <Link key={item.href} href={item.href} className={cn('nav-item', isActive && 'active')} onClick={close} title={item.label} aria-current={isActive ? 'page' : undefined}>
                    <span className="nav-item-icon" aria-hidden="true"><item.icon /></span>
                    <span>{item.label}</span>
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
