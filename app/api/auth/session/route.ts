// app/api/auth/session/route.ts — Verify active session cookie for client session bootstrap
import { NextRequest, NextResponse } from 'next/server'
import { buildSessionCookieAttributes } from '@/lib/auth/cookie-policy'
import {
  createSession,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  validateSessionToken,
} from '@/lib/auth/session'

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()
    const sessionData = await validateSessionToken(rawToken)
    if (sessionData) {
      return NextResponse.json({
        ok: true,
        authenticated: true,
        user: { id: sessionData.user.id, username: sessionData.user.username },
      })
    }

    const passcodeConfigured = Boolean((process.env.SITE_PASSCODE ?? '').trim())
    if (!passcodeConfigured) {
      const created = await createSession(
        'site-owner',
        req.headers.get('x-forwarded-for') || '127.0.0.1',
        req.headers.get('user-agent') || 'unknown',
      )
      const res = NextResponse.json({ ok: true, authenticated: true })
      res.cookies.set(buildSessionCookieAttributes(req, created.token, SESSION_TTL_SECONDS))
      return res
    }

    return NextResponse.json(
      { ok: false, authenticated: false, error: 'Unauthorized' },
      { status: 401 },
    )
  } catch {
    return NextResponse.json(
      { ok: false, authenticated: false, error: 'Session check failed' },
      { status: 500 },
    )
  }
}
