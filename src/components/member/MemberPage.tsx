import { MessageSquareWarning, Megaphone, Wallet } from 'lucide-react'
import type { ReactNode } from 'react'
import TopNav from '@/components/layout/TopNav'
import { Tabs } from '@/components/ui'
import { tr, type Lang } from '@/lib/i18n'
import LanguageSwitch from './LanguageSwitch'

/** Around every page for members: the title, the three sections (a bar at the bottom on a phone) and the language. */
export default function MemberPage({ lang, active, title, subtitle, children }: { lang: Lang; active: 'account' | 'notices' | 'complaints'; title: string; subtitle: string; children: ReactNode }) {
  return (
    <>
      <TopNav title={title} subtitle={subtitle} />
      <div className="admin-content" lang={lang}>
        <LanguageSwitch lang={lang} className="justify-end mb-3" />
        <Tabs bar label={tr(lang, 'My society')} active={active} items={[
          { id: 'account', label: tr(lang, 'My account'), href: '/my', icon: <Wallet /> },
          { id: 'notices', label: tr(lang, 'Notices'), href: '/my/notices', icon: <Megaphone /> },
          { id: 'complaints', label: tr(lang, 'Complaints'), href: '/my/complaints', icon: <MessageSquareWarning /> },
        ]} />
        <div className="mt-4">{children}</div>
      </div>
    </>
  )
}
