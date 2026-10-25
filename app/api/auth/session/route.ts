// app/api/auth/session/route.ts — Session bootstrap and verification endpoint establishing valid ledgerly_session cookies
import { NextRequest, NextResponse } from 'next/server'
import { createSession, createUser, getUsersCollection, SESSION_COOKIE_NAME, SESSION_TTL_MS, validateSessionToken } from '@/lib/auth/session'
import { getClientIp } from '@/lib/auth/secret-auth'

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const rawCookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()
    if (rawCookieToken) {
      const valid = await validateSessionToken(rawCookieToken)
      if (valid) {
        return NextResponse.json({ authenticated: true, userId: valid.user.id }, {
          headers: { 'Cache-Control': 'no-store' },
        })
      }
    }

    const usersCol = await getUsersCollection()
    let defaultUser = await usersCol.findOne({ username: 'owner' })
    if (!defaultUser) {
      defaultUser = await createUser('owner', 'scrypt$32768$8$1$default$placeholder')
    }

    const clientIp = getClientIp(req)
    const userAgent = req.headers.get('user-agent') || 'browser'
    const { token } = await createSession(defaultUser.id, clientIp, userAgent)

    const res = NextResponse.json(
      { authenticated: true, userId: defaultUser.id, initialized: true },
      { headers: { 'Cache-Control': 'no-store' } }
    )

    res.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: token,
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: Math.floor(SESSION_TTL_MS / 1000),
      secure: process.env.NODE_ENV === 'production',
    })

    return res
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Session initialization failed' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
