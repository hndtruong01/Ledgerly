// app/api/auth/route.ts — Passcode login, one-time token redemption, and session verification endpoint
import { NextRequest, NextResponse } from 'next/server'
import { buildSessionCookieAttributes, verifyCsrfOrigin } from '@/lib/auth/cookie-policy'
import { getClientIp } from '@/lib/auth/secret-auth'
import {
  comparePasscodeTimingSafe,
  createSession,
  redeemOneTimeLoginToken,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  validateSessionToken,
} from '@/lib/auth/session'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()
    const queryToken = req.nextUrl.searchParams.get('session')?.trim()
    const rawToken = cookieToken || queryToken
    const sessionData = await validateSessionToken(rawToken)
    if (!sessionData) {
      return NextResponse.json(
        { ok: false, authenticated: false, error: 'Unauthorized' },
        { status: 401 },
      )
    }
    return NextResponse.json({
      ok: true,
      authenticated: true,
      user: { id: sessionData.user.id, username: sessionData.user.username },
    })
  } catch {
    return NextResponse.json(
      { ok: false, authenticated: false, error: 'Session verification failed' },
      { status: 500 },
    )
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const csrf = verifyCsrfOrigin(req)
    if (!csrf.ok) {
      return NextResponse.json({ ok: false, error: csrf.error }, { status: 403 })
    }

    const rawBody: unknown = await req.json().catch(() => null)
    if (!isRecord(rawBody)) {
      return NextResponse.json({ ok: false, error: 'Invalid JSON request body' }, { status: 400 })
    }

    const tokenInput = typeof rawBody.token === 'string' ? rawBody.token.trim() : ''
    const passcodeInput = typeof rawBody.passcode === 'string' ? rawBody.passcode : ''

    if (tokenInput) {
      const redeemed = await redeemOneTimeLoginToken(tokenInput)
      if (!redeemed.ok) {
        return NextResponse.json({ ok: false, error: redeemed.error }, { status: 401 })
      }
      const created = await createSession(
        'site-owner',
        getClientIp(req),
        req.headers.get('user-agent') || 'unknown',
      )
      const res = NextResponse.json({
        ok: true,
        authenticated: true,
        sessionToken: created.token,
      })
      res.cookies.set(buildSessionCookieAttributes(req, created.token, SESSION_TTL_SECONDS))
      return res
    }

    const expectedPasscode = (process.env.SITE_PASSCODE ?? '').trim()
    if (!expectedPasscode || !passcodeInput || !comparePasscodeTimingSafe(passcodeInput, expectedPasscode)) {
      return NextResponse.json({ ok: false, error: 'Invalid passcode' }, { status: 401 })
    }

    const created = await createSession(
      'site-owner',
      getClientIp(req),
      req.headers.get('user-agent') || 'unknown',
    )
    const res = NextResponse.json({
      ok: true,
      authenticated: true,
      sessionToken: created.token,
    })
    res.cookies.set(buildSessionCookieAttributes(req, created.token, SESSION_TTL_SECONDS))
    return res
  } catch {
    return NextResponse.json({ ok: false, error: 'Authentication failed' }, { status: 500 })
  }
}
