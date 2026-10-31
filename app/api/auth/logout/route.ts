// app/api/auth/logout/route.ts — Session revocation and cookie clearing endpoint
import { NextRequest, NextResponse } from 'next/server'
import { buildSessionCookieAttributes, verifyCsrfOrigin } from '@/lib/auth/cookie-policy'
import { revokeSession, SESSION_COOKIE_NAME } from '@/lib/auth/session'

const clearCookieAndRevoke = async (req: NextRequest): Promise<NextResponse> => {
  const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()
  if (rawToken) {
    await revokeSession(rawToken)
  }
  const res = NextResponse.json(
    { ok: true, loggedOut: true },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  )
  res.cookies.set(buildSessionCookieAttributes(req, '', 0))
  return res
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const csrfCheck = verifyCsrfOrigin(req)
  if (!csrfCheck.ok) {
    return NextResponse.json(
      { ok: false, error: csrfCheck.error },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  }
  return clearCookieAndRevoke(req)
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  return clearCookieAndRevoke(req)
}
