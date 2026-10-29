// app/api/auth/session/route.ts — Session status check and passcode re-verification endpoint (never mints unauthenticated sessions)
import { NextRequest, NextResponse } from 'next/server'
import {
  comparePasscodeTimingSafe,
  SESSION_COOKIE_NAME,
  validateSessionToken,
} from '@/lib/auth/session'

export async function GET(req: NextRequest): Promise<NextResponse> {
  const rawCookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()
  if (!rawCookieToken) {
    return NextResponse.json(
      { authenticated: false, error: 'Unauthorized' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    )
  }
  const valid = await validateSessionToken(rawCookieToken)
  if (!valid) {
    return NextResponse.json(
      { authenticated: false, error: 'Session expired or invalid' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    )
  }
  return NextResponse.json(
    { authenticated: true, userId: valid.user.id },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  )
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const rawCookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()
    const valid = rawCookieToken ? await validateSessionToken(rawCookieToken) : null
    if (!valid) {
      return NextResponse.json(
        { ok: false, error: 'No active session' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    const body = (await req.json().catch(() => ({}))) as { password?: string; passcode?: string }
    const submitted = typeof body.passcode === 'string' ? body.passcode : (body.password ?? '')
    const expected = process.env.SITE_PASSCODE ?? ''
    if (!expected || !comparePasscodeTimingSafe(submitted, expected)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid passcode' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    return NextResponse.json({ ok: true, verified: true }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err: unknown) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Verification failed' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
