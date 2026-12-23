// app/api/auth/session/route.ts — Verify active session cookie (never auto-creates sessions)
import { NextRequest, NextResponse } from 'next/server'
import {
  isSitePasscodeConfigured,
  SESSION_COOKIE_NAME,
  validateSessionToken,
} from '@/lib/auth/session'

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    if (!isSitePasscodeConfigured()) {
      return NextResponse.json(
        { ok: false, authenticated: false, error: 'SITE_PASSCODE is not configured on the server' },
        { status: 503 },
      )
    }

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
      { ok: false, authenticated: false, error: 'Session check failed' },
      { status: 500 },
    )
  }
}
