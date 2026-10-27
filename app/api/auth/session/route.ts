// app/api/auth/session/route.ts — Session bootstrap, verification, and login password re-verification endpoint
import { NextRequest, NextResponse } from 'next/server'
import { hashPassword, verifyPassword } from '@/lib/auth/password'
import { getClientIp } from '@/lib/auth/secret-auth'
import { createSession, createUser, getUsersCollection, SESSION_COOKIE_NAME, SESSION_TTL_MS, validateSessionToken, type UserDocument } from '@/lib/auth/session'

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const rawCookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()
    if (rawCookieToken) {
      const valid = await validateSessionToken(rawCookieToken)
      if (valid) {
        return NextResponse.json({ authenticated: true, userId: valid.user.id }, { headers: { 'Cache-Control': 'no-store' } })
      }
    }

    const usersCol = await getUsersCollection()
    let defaultUser: UserDocument | null = await usersCol.findOne({ username: 'owner' })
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

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const body = (await req.json()) as { password?: string }
    const password = (body.password ?? '').trim()
    if (!password) {
      return NextResponse.json({ ok: false, error: 'Password is required' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
    }
    const rawCookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()
    const valid = rawCookieToken ? await validateSessionToken(rawCookieToken) : null
    const usersCol = await getUsersCollection()
    const user: UserDocument | null = valid?.user ?? (await usersCol.findOne({ username: 'owner' }))
    if (!user) {
      return NextResponse.json({ ok: false, error: 'No active user session' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
    }
    if (user.passwordHash.endsWith('$default$placeholder')) {
      const envPass = (process.env.LEDGERLY_PASSWORD ?? '').trim()
      if (envPass && password !== envPass) {
        return NextResponse.json({ ok: false, error: 'Invalid login password' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
      }
      const newHash = await hashPassword(password)
      await usersCol.updateOne({ id: user.id }, { $set: { passwordHash: newHash } })
      return NextResponse.json({ ok: true, verified: true }, { headers: { 'Cache-Control': 'no-store' } })
    }
    const matches = await verifyPassword(password, user.passwordHash)
    if (!matches) {
      return NextResponse.json({ ok: false, error: 'Invalid login password' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
    }
    return NextResponse.json({ ok: true, verified: true }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err: unknown) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Password verification failed' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
