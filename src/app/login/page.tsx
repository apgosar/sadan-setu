'use client'

import { useState, type FormEvent } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { versionLabel, buildTitle } from '@/lib/version'
import { ERROR_KINDS } from '@/lib/errors'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { APP_NAME, APP_TAGLINE } from '@/lib/brand'
import { Alert, Button, PhoneField, Tabs, TextField } from '@/components/ui'
import AppLogo from '@/components/layout/AppLogo'

type Method = 'otp' | 'password'

export default function LoginPage() {
  const router = useRouter()
  const [method, setMethod] = useState<Method>('otp')
  const [mobile, setMobile] = useState('')
  const [code, setCode] = useState('')
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null)
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [loading, setLoading] = useState(false)

  const done = (res: Awaited<ReturnType<typeof signIn>> | undefined, wrong: string) => {
    if (res?.code === 'too_many_attempts') setError(ERROR_KINDS.tooManyRequests.message)
    else if (res?.error) setError(wrong)
    else { router.push('/dashboard'); router.refresh() }
  }

  async function sendCode(e: FormEvent) {
    e.preventDefault()
    setError(''); setInfo(''); setLoading(true)
    try {
      const { data } = await fetchJson('/api/login/otp', jsonRequest('POST', { mobile }))
      setCodeSentTo(data.maskedMobile)
      setInfo(data.simulated ? 'Test mode: WhatsApp is not connected on this computer, so the code is in the server log' : `If ${data.maskedMobile} belongs to an office bearer, a code is on its way on WhatsApp`)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  async function verifyCode(e: FormEvent) {
    e.preventDefault()
    setError(''); setLoading(true)
    const res = await signIn('otp', { mobile, code, redirect: false })
    setLoading(false)
    done(res, 'That code is not right or has expired. Request a new one')
  }

  async function passwordSignIn(e: FormEvent) {
    e.preventDefault()
    setError(''); setLoading(true)
    const res = await signIn('password', { login, password, redirect: false })
    setLoading(false)
    done(res, 'Mobile number, email or password is not right')
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">
          <AppLogo className="auth-logo-icon" />
          <div>
            <div className="auth-logo-name">{APP_NAME}</div>
            <div className="auth-logo-sub">{APP_TAGLINE}</div>
          </div>
        </div>

        <h1 className="auth-title">Office bearer sign in</h1>
        <p className="auth-subtitle">Use the mobile number the society registered for you</p>

        <div className="mb-5">
          <Tabs<Method> label="Sign-in method" active={method} onChange={(m) => { setMethod(m); setError(''); setInfo('') }}
            items={[{ id: 'otp', label: 'WhatsApp code' }, { id: 'password', label: 'Password' }]} />
        </div>

        {error && <div className="mb-4"><Alert variant="danger">{error}</Alert></div>}
        {info && <div className="mb-4"><Alert variant="info">{info}</Alert></div>}

        {method === 'otp' ? (
          codeSentTo ? (
            <form onSubmit={verifyCode} className="flex dir-col gap-5">
              <TextField id="code" label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required autoFocus />
              <Button type="submit" variant="primary" size="lg" block loading={loading}>Sign in</Button>
              <Button type="button" variant="ghost" block onClick={() => { setCodeSentTo(null); setCode(''); setInfo('') }}>Use another number</Button>
            </form>
          ) : (
            <form onSubmit={sendCode} className="flex dir-col gap-5">
              <PhoneField id="mobile" label="Mobile number" value={mobile} onValueChange={setMobile} required autoFocus />
              <Button type="submit" variant="primary" size="lg" block loading={loading}>Send code on WhatsApp</Button>
            </form>
          )
        ) : (
          <form onSubmit={passwordSignIn} className="flex dir-col gap-5">
            <TextField id="login" label="Mobile number or email" autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} required autoFocus />
            <TextField id="password" label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <Button type="submit" variant="primary" size="lg" block loading={loading}>Sign in</Button>
          </form>
        )}
        <div title={buildTitle()} className="mt-5 text-center text-xs text-muted">{versionLabel()}</div>
      </div>
    </div>
  )
}
