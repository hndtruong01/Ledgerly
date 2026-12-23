// middleware.ts — Global site authentication middleware protecting all pages and API routes except /login and /api/auth, with one-time login link redemption
import { NextResponse, type NextRequest } from 'next/server'
import { buildSessionCookieAttributes } from '@/lib/auth/cookie-policy'
import {
  buildLoginRedirectUrl,
  hasSecretQueryParams,
  sanitizeRedirectTarget,
  stripSecretsFromTargetUrl,
} from '@/lib/auth/redirect-target'

const SESSION_COOKIE_NAME = 'ledgerly_session'
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60

const isValidSessionTokenFormat = (val: string | undefined): val is string =>
  Boolean(val && val.length === 64 && /^[0-9a-fA-F]+$/.test(val))

const verifySessionCookie = async (req: NextRequest, rawSession: string | undefined): Promise<boolean> => {
  if (!isValidSessionTokenFormat(rawSession)) return false
  try {
    const verifyUrl = new URL('/api/auth', req.url)
    const verifyRes = await fetch(verifyUrl, {
      method: 'GET',
      headers: { cookie: `${SESSION_COOKIE_NAME}=${rawSession}` },
      cache: 'no-store',
    })
    return verifyRes.ok
  } catch {
    return false
  }
}

const parseRedeemResponse = async (res: Response): Promise<{ ok?: boolean; sessionToken?: string; error?: string }> => {
  const raw: unknown = await res.json().catch(() => null)
  if (typeof raw !== 'object' || raw === null) return {}
  return {
    ok: 'ok' in raw && typeof raw.ok === 'boolean' ? raw.ok : undefined,
    sessionToken: 'sessionToken' in raw && typeof raw.sessionToken === 'string' ? raw.sessionToken : undefined,
    error: 'error' in raw && typeof raw.error === 'string' ? raw.error : undefined,
  }
}

export async function middleware(req: NextRequest): Promise<NextResponse> {
  const { pathname, search, searchParams } = req.nextUrl

  // 1. Allow public auth, health, and version endpoints
  if (
    pathname === '/api/auth' ||
    pathname.startsWith('/api/auth/') ||
    pathname === '/api/health' ||
    pathname === '/api/version'
  ) {
    const requestHeaders = new Headers(req.headers)
    requestHeaders.set('x-login-middleware', 'active')
    return NextResponse.next({ request: { headers: requestHeaders } })
  }

  const isApiRoute = pathname.startsWith('/api/')
  const passcodeConfigured = Boolean((process.env.SITE_PASSCODE ?? '').trim())

  // 2. If any page other than /login is requested with ?token=... (e.g. /vanity?token=...&autostart=1&delay=30),
  // redirect to /login?token=...&next=/vanity?autostart=1&delay=30 so GET /login verifies and redeems the token
  if (!isApiRoute && pathname !== '/login' && req.method === 'GET' && searchParams.has('token')) {
    const tokenVal = searchParams.get('token') ?? ''
    const cleanTargetUrl = new URL(pathname + search, req.url)
    cleanTargetUrl.searchParams.delete('token')
    const rawTarget = cleanTargetUrl.pathname + (cleanTargetUrl.search || '')
    const loginUrl = buildLoginRedirectUrl(req.url, rawTarget)
    loginUrl.searchParams.set('token', tokenVal)
    return NextResponse.redirect(loginUrl, 302)
  }

  const rawSession = req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()

  // 3. Handle /login (including GET /login?token=... one-time login link verification and already-authenticated redirect)
  if (pathname === '/login') {
    const targetPath = sanitizeRedirectTarget(searchParams.get('next'))
    const tokenParam = req.method === 'GET' ? searchParams.get('token') : null
    if (tokenParam !== null) {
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
        const data = await parseRedeemResponse(redeemRes)
        if (redeemRes.ok && data.ok && data.sessionToken) {
          const redirectRes = NextResponse.redirect(new URL(targetPath, req.url), 302)
          redirectRes.cookies.set(buildSessionCookieAttributes(req, data.sessionToken, SESSION_TTL_SECONDS))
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

    if (passcodeConfigured && req.method === 'GET' && (await verifySessionCookie(req, rawSession))) {
      return NextResponse.redirect(new URL(targetPath, req.url), 302)
    }

    return NextResponse.next()
  }

  // 4. Fail closed if SITE_PASSCODE is not configured
  if (!passcodeConfigured) {
    if (isApiRoute) {
      return NextResponse.json(
        { ok: false, error: 'SITE_PASSCODE is not configured on the server' },
        { status: 503 },
      )
    }
    const fullTarget = pathname + (search || '')
    return NextResponse.redirect(buildLoginRedirectUrl(req.url, fullTarget), 302)
  }

  // 5. Verify session cookie (or forward Bearer token to route-level authenticateSecretRoute)
  const hasBearerHeader = Boolean(req.headers.get('authorization')?.startsWith('Bearer '))
  const sessionValid = await verifySessionCookie(req, rawSession)

  if (!sessionValid) {
    if (isApiRoute) {
      if (hasBearerHeader) {
        const requestHeaders = new Headers(req.headers)
        requestHeaders.set('x-login-middleware', 'active')
        return NextResponse.next({ request: { headers: requestHeaders } })
      }
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
    }
    const fullTarget = pathname + (search || '')
    const redirectRes = NextResponse.redirect(buildLoginRedirectUrl(req.url, fullTarget), 302)
    if (rawSession) {
      redirectRes.cookies.set(buildSessionCookieAttributes(req, '', 0))
    }
    return redirectRes
  }

  if (!isApiRoute && req.method === 'GET' && hasSecretQueryParams(req.nextUrl)) {
    const cleanedUrl = new URL(pathname + (search || ''), req.url)
    stripSecretsFromTargetUrl(cleanedUrl)
    return NextResponse.redirect(cleanedUrl, 302)
  }

  const requestHeaders = new Headers(req.headers)
  requestHeaders.set('x-login-middleware', 'active')
  return NextResponse.next({ request: { headers: requestHeaders } })
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
