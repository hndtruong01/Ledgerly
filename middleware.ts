// middleware.ts — Global site authentication middleware protecting all pages and API routes except /login and /api/auth, with one-time login link redemption
import { NextResponse, type NextRequest } from 'next/server'

const SESSION_COOKIE_NAME = 'ledgerly_session'
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60

const sanitizeRedirectTarget = (rawNext: string | null): string => {
  if (!rawNext) return '/'
  const trimmed = rawNext.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/login')) {
    return '/'
  }
  return trimmed
}

const isValidSessionTokenFormat = (val: string | undefined): val is string =>
  Boolean(val && val.length === 64 && /^[0-9a-fA-F]+$/.test(val))

export async function middleware(req: NextRequest): Promise<NextResponse> {
  const { pathname, search, searchParams } = req.nextUrl

  // 1. Allow /api/auth and /api/auth/* (passcode login, logout, token redemption, session verify)
  if (pathname === '/api/auth' || pathname.startsWith('/api/auth/')) {
    const requestHeaders = new Headers(req.headers)
    requestHeaders.set('x-login-middleware', 'active')
    return NextResponse.next({ request: { headers: requestHeaders } })
  }

  const isApiRoute = pathname.startsWith('/api/')

  // 2. If any page other than /login is requested with ?token=... (e.g. /vanity?token=...&autostart=1&delay=30),
  // redirect to /login?token=...&next=/vanity?autostart=1&delay=30 so GET /login verifies and redeems the token
  if (!isApiRoute && pathname !== '/login' && req.method === 'GET' && searchParams.has('token')) {
    const tokenVal = searchParams.get('token') ?? ''
    const cleanTargetUrl = new URL(pathname + search, req.url)
    cleanTargetUrl.searchParams.delete('token')
    const targetPathWithParams = cleanTargetUrl.pathname + (cleanTargetUrl.search || '')
    const loginUrl = new URL('/login', req.url)
    loginUrl.searchParams.set('token', tokenVal)
    loginUrl.searchParams.set('next', targetPathWithParams)
    return NextResponse.redirect(loginUrl, 302)
  }

  // 3. Handle /login (including GET /login?token=... one-time login link verification)
  if (pathname === '/login') {
    const tokenParam = req.method === 'GET' ? searchParams.get('token') : null
    if (tokenParam !== null) {
      const targetPath = sanitizeRedirectTarget(searchParams.get('next'))
      try {
        const redeemRes = await fetch(new URL('/api/auth', req.url), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': req.headers.get('x-forwarded-for') || '127.0.0.1',
            'user-agent': req.headers.get('user-agent') || 'unknown',
          },
          body: JSON.stringify({ token: tokenParam }),
          cache: 'no-store',
        })
        const data = (await redeemRes.json().catch(() => ({}))) as {
          ok?: boolean
          sessionToken?: string
          error?: string
        }
        if (redeemRes.ok && data.ok && data.sessionToken) {
          const redirectRes = NextResponse.redirect(new URL(targetPath, req.url), 302)
          redirectRes.cookies.set({
            name: SESSION_COOKIE_NAME,
            value: data.sessionToken,
            httpOnly: true,
            sameSite: 'strict',
            secure: process.env.NODE_ENV === 'production',
            path: '/',
            maxAge: SESSION_TTL_SECONDS,
            expires: new Date(Date.now() + SESSION_TTL_SECONDS * 1000),
          })
          return redirectRes
        }
        // Used, expired, or invalid token -> fall back to normal passcode form on /login with error
        const requestHeaders = new Headers(req.headers)
        requestHeaders.set('x-auth-token-error', data.error || 'Invalid or expired one-time login link')
        return NextResponse.next({ request: { headers: requestHeaders } })
      } catch {
        const requestHeaders = new Headers(req.headers)
        requestHeaders.set('x-auth-token-error', 'Failed to verify one-time login link')
        return NextResponse.next({ request: { headers: requestHeaders } })
      }
    }
    return NextResponse.next()
  }

  // 4. Verify session cookie for all protected pages and API routes
  const rawSession = req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()
  let sessionValid = false

  if (isValidSessionTokenFormat(rawSession)) {
    try {
      const verifyUrl = new URL(`/api/auth?session=${encodeURIComponent(rawSession)}`, req.url)
      const verifyRes = await fetch(verifyUrl, {
        method: 'GET',
        headers: { cookie: `${SESSION_COOKIE_NAME}=${rawSession}` },
        cache: 'no-store',
      })
      sessionValid = verifyRes.ok
    } catch {
      sessionValid = false
    }
  }

  if (!sessionValid) {
    if (isApiRoute) {
      return NextResponse.json(
        { error: 'Unauthorized: Valid session required' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    const loginUrl = new URL('/login', req.url)
    const fullTarget = pathname + (search || '')
    if (fullTarget && fullTarget !== '/') {
      loginUrl.searchParams.set('next', fullTarget)
    }
    const redirectRes = NextResponse.redirect(loginUrl, 302)
    if (rawSession) {
      redirectRes.cookies.set({
        name: SESSION_COOKIE_NAME,
        value: '',
        httpOnly: true,
        sameSite: 'strict',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 0,
        expires: new Date(0),
      })
    }
    return redirectRes
  }

  const requestHeaders = new Headers(req.headers)
  requestHeaders.set('x-login-middleware', 'active')
  return NextResponse.next({ request: { headers: requestHeaders } })
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
