// app/api/auth/route.ts — Exchanges APP_ACCESS_KEY for a 7-day expiring httpOnly session cookie and handles logout

import { NextRequest, NextResponse } from 'next/server'
import {
  ACCESS_COOKIE_NAME,
  checkRateLimit,
  extractClientIp,
  SESSION_TTL_SECONDS,
  signSessionToken,
  verifyAccessKey,
  verifySessionCookieValue,
} from '@/lib/auth'

export async function GET(req: NextRequest): Promise<NextResponse> {
  const ip: string = extractClientIp(req.headers)
  const rate = await checkRateLimit(ip)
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
  const rate = await checkRateLimit(ip)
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

    const token: string = signSessionToken(accessKey)
    const isProduction: boolean = process.env.NODE_ENV === 'production'
    const response = NextResponse.json({
      authenticated: true,
      maxAgeSeconds: SESSION_TTL_SECONDS,
    })
    response.cookies.set(ACCESS_COOKIE_NAME, token, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'strict',
      path: '/',
      maxAge: SESSION_TTL_SECONDS,
    })
    return response
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }
}

export async function DELETE(): Promise<NextResponse> {
  const isProduction: boolean = process.env.NODE_ENV === 'production'
  const response = NextResponse.json({ authenticated: false })
  response.cookies.set(ACCESS_COOKIE_NAME, '', {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'strict',
    path: '/',
    maxAge: 0,
  })
  return response
}
