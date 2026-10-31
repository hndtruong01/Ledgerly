// app/api/auth/route.ts — Passcode login (timingSafeEqual against SITE_PASSCODE), one-time token redemption, and session verification
import { NextRequest, NextResponse } from 'next/server'
import {
  buildSessionCookieAttributes,
  diagnoseCookieEnvironment,
  verifyCsrfOrigin,
} from '@/lib/auth/cookie-policy'
import { getClientIp } from '@/lib/auth/secret-auth'
import {
  comparePasscodeTimingSafe,
  createSession,
  redeemOneTimeLoginToken,
  SESSION_COOKIE_NAME,
  validateSessionToken,
} from '@/lib/auth/session'

const setSessionCookie = (req: NextRequest, res: NextResponse, sessionToken: string): void => {
  res.cookies.set(buildSessionCookieAttributes(req, sessionToken))
}

const parseAuthRequestBody = async (req: NextRequest): Promise<{ passcode?: string; token?: string }> => {
  const raw: unknown = await req.json().catch(() => null)
  if (typeof raw !== 'object' || raw === null) return {}
  const passcode = 'passcode' in raw && typeof raw.passcode === 'string' ? raw.passcode : undefined
  const token = 'token' in raw && typeof raw.token === 'string' ? raw.token : undefined
  return { passcode, token }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const token = req.nextUrl.searchParams.get('session')?.trim() || req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()
  if (!token) {
    return NextResponse.json({ authenticated: false, error: 'Unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
  }
  const valid = await validateSessionToken(token)
  if (!valid) {
    return NextResponse.json({ authenticated: false, error: 'Session expired or revoked' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
  }
  return NextResponse.json(
    { authenticated: true, sessionId: valid.session.id, expiresAt: valid.session.expiresAt.toISOString() },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  )
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    // Enforce Origin-header CSRF protection for both AI Studio preview and production
    const csrfCheck = verifyCsrfOrigin(req)
    if (!csrfCheck.ok) {
      return NextResponse.json(
        { ok: false, error: csrfCheck.error },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      )
    }

    const diag = diagnoseCookieEnvironment(req)
    const body = await parseAuthRequestBody(req)
    const ip = getClientIp(req)
    const userAgent = req.headers.get('user-agent') || 'unknown'

    // 1. One-time login link token redemption
    if (typeof body.token === 'string' && body.token.trim().length > 0) {
      const redeemed = await redeemOneTimeLoginToken(body.token)
      if (!redeemed.ok) {
        return NextResponse.json({ ok: false, error: redeemed.error }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
      }
      const { token: sessionToken, session } = await createSession('site-owner', ip, userAgent)
      const res = NextResponse.json(
        {
          ok: true,
          sessionToken,
          expiresAt: session.expiresAt.toISOString(),
          ...(diag.plainHttpIframeBlocker
            ? {
                warning:
                  'Preview is served over plain HTTP; browsers block SameSite=None; Secure cookies over HTTP. Open the preview/production URL directly in a top-level browser tab.',
              }
            : {}),
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      )
      setSessionCookie(req, res, sessionToken)
      return res
    }

    // 2. Plain SITE_PASSCODE login via timingSafeEqual (padded to equal byte length first)
    const configuredPasscode = process.env.SITE_PASSCODE ?? ''
    if (!configuredPasscode) {
      return NextResponse.json({ ok: false, error: 'SITE_PASSCODE is not configured on the server' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
    }

    const submitted = typeof body.passcode === 'string' ? body.passcode : ''
    if (!comparePasscodeTimingSafe(submitted, configuredPasscode)) {
      return NextResponse.json({ ok: false, error: 'Invalid passcode' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
    }

    const { token: sessionToken, session } = await createSession('site-owner', ip, userAgent)
    const res = NextResponse.json(
      {
        ok: true,
        expiresAt: session.expiresAt.toISOString(),
        ...(diag.plainHttpIframeBlocker
          ? {
              warning:
                'Preview is served over plain HTTP; browsers block SameSite=None; Secure cookies over HTTP. Open the preview/production URL directly in a top-level browser tab.',
            }
          : {}),
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    )
    setSessionCookie(req, res, sessionToken)
    return res
  } catch (err: unknown) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Authentication failed' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
