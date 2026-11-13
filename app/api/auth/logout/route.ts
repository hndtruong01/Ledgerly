// app/api/auth/logout/route.ts — Revoke active session in MongoDB and clear session cookie
import { NextRequest, NextResponse } from 'next/server'
import { buildSessionCookieAttributes } from '@/lib/auth/cookie-policy'
import { revokeSession, SESSION_COOKIE_NAME } from '@/lib/auth/session'

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()
    if (rawToken) {
      await revokeSession(rawToken)
    }
    const res = NextResponse.json({ ok: true })
    res.cookies.set(buildSessionCookieAttributes(req, '', 0))
    return res
  } catch {
    const res = NextResponse.json({ ok: false, error: 'Logout failed' }, { status: 500 })
    res.cookies.set(buildSessionCookieAttributes(req, '', 0))
    return res
  }
}
