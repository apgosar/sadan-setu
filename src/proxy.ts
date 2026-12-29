import { auth } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { canAccessPath, homePath } from '@/lib/authz'

export default auth(async (req) => {
  const { pathname } = req.nextUrl
  const isLoggedIn = !!req.auth

  // Always allow: static assets, Next.js internals, the sign-in API and the PWA files
  const alwaysPublic = /^\/(api\/auth|api\/login|api\/cron|api\/webhooks|api\/health|_next\/static|_next\/image|favicon\.ico|icon\.svg|apple-icon\.png|manifest\.webmanifest|sw\.js|icons\/)/.test(pathname)
  if (alwaysPublic) return NextResponse.next()

  if (pathname === '/login') {
    if (isLoggedIn) return NextResponse.redirect(new URL(homePath(req.auth?.user?.role), req.url))
    return NextResponse.next()
  }

  if (!isLoggedIn) {
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Please sign in to continue' }, { status: 401 })
    return NextResponse.redirect(new URL('/login', req.url))
  }

  const user = req.auth?.user
  // Signed in, but not working in a society yet: they pick one (a platform admin may also go to the platform pages)
  const outsideSociety = pathname === '/select-society' || pathname.startsWith('/api/session') || (user?.platform && (pathname.startsWith('/platform') || pathname.startsWith('/api/platform')))
  if (!user?.societyId && !outsideSociety) {
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Choose a society first' }, { status: 403 })
    return NextResponse.redirect(new URL('/select-society', req.url))
  }

  // Page access by role (API routes check their own permission as well)
  const role = pathname.startsWith('/platform') ? (user?.platform ? 'PLATFORM' : user?.role) : user?.role
  if (!pathname.startsWith('/api/') && !outsideSociety && !canAccessPath(role, pathname)) {
    return NextResponse.redirect(new URL(homePath(role), req.url))
  }
  if (pathname.startsWith('/platform') && !user?.platform) return NextResponse.redirect(new URL(homePath(user?.role), req.url))

  return NextResponse.next()
})

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png).*)'],
}
