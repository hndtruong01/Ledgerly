// app/api/auth/logout/route.ts — Session revocation and cookie clearing endpoint
import { NextRequest, NextResponse } from 'next/server'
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
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
    expires: new Date(0),
  })
  return res
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  return clearCookieAndRevoke(req)
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  return clearCookieAndRevoke(req)
}
