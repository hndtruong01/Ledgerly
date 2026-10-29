// app/api/auth/route.ts — Passcode login (timingSafeEqual against SITE_PASSCODE), one-time token redemption, and session verification
import { NextRequest, NextResponse } from 'next/server'
import { getClientIp } from '@/lib/auth/secret-auth'
import {
  comparePasscodeTimingSafe,
  createSession,
  redeemOneTimeLoginToken,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  validateSessionToken,
} from '@/lib/auth/session'

const setSessionCookie = (res: NextResponse, sessionToken: string): void => {
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: sessionToken,
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
    expires: new Date(Date.now() + SESSION_TTL_SECONDS * 1000),
  })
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
    const body = (await req.json().catch(() => ({}))) as { passcode?: string; token?: string }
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
        { ok: true, sessionToken, expiresAt: session.expiresAt.toISOString() },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      )
      setSessionCookie(res, sessionToken)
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
    const res = NextResponse.json({ ok: true, expiresAt: session.expiresAt.toISOString() }, { status: 200, headers: { 'Cache-Control': 'no-store' } })
    setSessionCookie(res, sessionToken)
    return res
  } catch (err: unknown) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Authentication failed' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
