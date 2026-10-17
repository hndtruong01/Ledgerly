// app/api/auth/route.ts — Exchanges APP_ACCESS_KEY for an httpOnly, secure, sameSite session cookie

import { NextRequest, NextResponse } from 'next/server'
import {
  ACCESS_COOKIE_NAME,
  checkRateLimit,
  computeSessionToken,
  extractClientIp,
  verifyAccessKey,
  verifySessionCookieValue,
} from '@/lib/auth'

export async function GET(req: NextRequest): Promise<NextResponse> {
  const ip: string = extractClientIp(req.headers)
  const rate = checkRateLimit(ip)
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many requests', retryAfterSeconds: rate.retryAfterSeconds },
      { status: 429 }
    )
  }

  const configuredKey: string = process.env.APP_ACCESS_KEY?.trim() || ''
  const cookieVal: string | undefined =
    req.cookies.get(ACCESS_COOKIE_NAME)?.value
  const authenticated: boolean = verifySessionCookieValue(cookieVal)

  return NextResponse.json({
    authenticated,
    keyConfigured: configuredKey.length > 0,
  })
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const ip: string = extractClientIp(req.headers)
  const rate = checkRateLimit(ip)
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many requests', retryAfterSeconds: rate.retryAfterSeconds },
      { status: 429 }
    )
  }

  try {
    const body = (await req.json()) as { accessKey?: unknown }
    const accessKey: string =
      typeof body.accessKey === 'string' ? body.accessKey.trim() : ''

    if (!verifyAccessKey(accessKey)) {
      return NextResponse.json(
        { error: 'Invalid or unconfigured APP_ACCESS_KEY' },
        { status: 401 }
      )
    }

    const token: string = computeSessionToken(accessKey)
    const response = NextResponse.json({ authenticated: true })
    response.cookies.set(ACCESS_COOKIE_NAME, token, {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/',
      maxAge: 60 * 60 * 12,
    })
    return response
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }
}

export async function DELETE(): Promise<NextResponse> {
  const response = NextResponse.json({ authenticated: false })
  response.cookies.set(ACCESS_COOKIE_NAME, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: '/',
    maxAge: 0,
  })
  return response
}
