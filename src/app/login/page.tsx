import { currentLang } from '@/lib/i18n-server'
import LoginForm from './LoginForm'

export default async function LoginPage() {
  return <LoginForm lang={await currentLang()} />
}
