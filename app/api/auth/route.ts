// app/api/auth/route.ts — Exchanges client-derived access proof for 7-day session cookie against APP_ACCESS_HASH

import { NextRequest, NextResponse } from 'next/server'
import {
  ACCESS_COOKIE_NAME,
  checkRateLimit,
  extractClientIp,
  getConfiguredAccessHash,
  SESSION_TTL_SECONDS,
  signSessionToken,
  verifyAccessProof,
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

  const configuredHash: string = getConfiguredAccessHash()
  const cookieVal: string | undefined =
    req.cookies.get(ACCESS_COOKIE_NAME)?.value
  const authenticated: boolean = verifySessionCookieValue(cookieVal)

  return NextResponse.json({
    authenticated,
    hashConfigured: configuredHash.length > 0,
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
    const body = (await req.json()) as { proof?: unknown; accessProof?: unknown }
    const rawProof =
      typeof body.proof === 'string'
        ? body.proof
        : typeof body.accessProof === 'string'
          ? body.accessProof
          : ''
    const proof = rawProof.trim()

    if (!verifyAccessProof(proof)) {
      return NextResponse.json(
        { error: 'Invalid or unconfigured access proof' },
        { status: 401 }
      )
    }

    const token: string = signSessionToken()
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
