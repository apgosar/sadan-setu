import { cookies } from 'next/headers'
import { isLang, LANG_COOKIE, type Lang } from '@/lib/i18n'

/** The language this browser chose (components/member/LanguageSwitch) */
export async function currentLang(): Promise<Lang> {
  const v = (await cookies()).get(LANG_COOKIE)?.value
  return isLang(v) ? v : 'en'
}
