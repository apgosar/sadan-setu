'use client'

import { useRouter } from 'next/navigation'
import { Button, cn } from '@/components/ui'
import { LANG_COOKIE, type Lang } from '@/lib/i18n'

const remember = (lang: Lang) => { document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax` }

/** English or Marathi, remembered in this browser. Each choice is written in its own script. */
export default function LanguageSwitch({ lang, className }: { lang: Lang; className?: string }) {
  const router = useRouter()
  const choose = (next: Lang) => { remember(next); router.refresh() }
  return (
    <div className={cn('flex gap-2', className)} role="group" aria-label="Language">
      <Button size="sm" variant={lang === 'en' ? 'secondary' : 'ghost'} aria-pressed={lang === 'en'} lang="en" onClick={() => choose('en')}>English</Button>
      <Button size="sm" variant={lang === 'mr' ? 'secondary' : 'ghost'} aria-pressed={lang === 'mr'} lang="mr" onClick={() => choose('mr')}>मराठी</Button>
    </div>
  )
}
