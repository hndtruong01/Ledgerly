// lib/auth/secret-auth.ts — Hard gate 503 auth verifier, login middleware validator, and IP rate limiter
import { NextRequest, NextResponse } from 'next/server'
import { SESSION_COOKIE_NAME, validateSessionToken, type SessionDocument, type UserDocument } from '@/lib/auth/session'
import { getRateLimitsCollection } from '@/lib/db/mongo'

export interface SecretAuthContext {
  userId: string
  user: UserDocument
  session: SessionDocument
  clientIp: string
}

export const getClientIp = (req: NextRequest): string => {
  const forwarded = req.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0].trim()
    if (first) return first
  }
  return req.headers.get('x-real-ip') || '127.0.0.1'
}

export const checkSecretRateLimit = async (ip: string, maxPerMinute: number = 30): Promise<boolean> => {
  try {
    const col = await getRateLimitsCollection()
    const now = new Date()
    const windowMinute = Math.floor(now.getTime() / 60000)
    const key = `secret_rl:${ip}:${windowMinute}`
    const expiresAt = new Date(now.getTime() + 120000)

    const res = await col.findOneAndUpdate(
      { key },
      {
        $inc: { count: 1 },
        $setOnInsert: { key, ip, windowMinute, createdAt: now, expiresAt },
      },
      { upsert: true, returnDocument: 'after' }
    )

    if (res && res.count > maxPerMinute) return false
    return true
  } catch {
    return true
  }
}

export const authenticateSecretRoute = async (
  req: NextRequest
): Promise<{ success: true; ctx: SecretAuthContext } | { success: false; response: NextResponse }> => {
  const clientIp = getClientIp(req)

  // 1. Hard Gate: Login middleware must be active
  const middlewareActive = req.headers.get('x-login-middleware') === 'active'
  if (!middlewareActive) {
    return {
      success: false,
      response: NextResponse.json(
        { error: 'Service Unavailable: Login middleware is required' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      ),
    }
  }

  // 2. Hard Gate: Never run in insecure production mode
  if (process.env.NODE_ENV === 'production') {
    if (process.env.ALLOW_INSECURE_AUTH === 'true' || process.env.INSECURE_SECRETS_MODE === 'true') {
      return {
        success: false,
        response: NextResponse.json(
          { error: 'Service Unavailable: Insecure mode strictly prohibited in production' },
          { status: 503, headers: { 'Cache-Control': 'no-store' } }
        ),
      }
    }
  }

  // 3. Hard Gate: Valid session must exist
  const rawCookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()
  const authHeader = req.headers.get('authorization')
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined
  const token = rawCookieToken || bearerToken

  if (!token) {
    return {
      success: false,
      response: NextResponse.json(
        { error: 'Service Unavailable: Valid session required' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      ),
    }
  }

  const sessionData = await validateSessionToken(token)
  if (!sessionData) {
    return {
      success: false,
      response: NextResponse.json(
        { error: 'Service Unavailable: Session expired or invalid' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      ),
    }
  }

  return {
    success: true,
    ctx: {
      userId: sessionData.user.id,
      user: sessionData.user,
      session: sessionData.session,
      clientIp,
    },
  }
}
