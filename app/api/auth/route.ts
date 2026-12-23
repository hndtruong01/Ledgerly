// app/api/auth/route.ts — Passcode login, one-time token redemption, and session verification endpoint
import { NextRequest, NextResponse } from 'next/server'
import { buildSessionCookieAttributes, verifyCsrfOrigin } from '@/lib/auth/cookie-policy'
import { getClientIp } from '@/lib/auth/secret-auth'
import {
  comparePasscodeTimingSafe,
  createSession,
  isSitePasscodeConfigured,
  redeemOneTimeLoginToken,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  SITE_OWNER_USER_ID,
  validateSessionToken,
} from '@/lib/auth/session'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

const missingPasscodeResponse = (): NextResponse =>
  NextResponse.json(
    { ok: false, authenticated: false, error: 'SITE_PASSCODE is not configured on the server' },
    { status: 503 },
  )

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    if (!isSitePasscodeConfigured()) return missingPasscodeResponse()
    const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()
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
    if (!isSitePasscodeConfigured()) return missingPasscodeResponse()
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
        SITE_OWNER_USER_ID,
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
    if (!passcodeInput || !comparePasscodeTimingSafe(passcodeInput, expectedPasscode)) {
      return NextResponse.json({ ok: false, error: 'Invalid passcode' }, { status: 401 })
    }

    const created = await createSession(
      SITE_OWNER_USER_ID,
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
