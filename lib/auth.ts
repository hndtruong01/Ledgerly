// lib/auth.ts — Expiring 7-day HMAC session cookie verification and MongoDB-backed IP rate limiter

import { createHmac, timingSafeEqual } from 'crypto'
import { getRateLimitsCollection } from '@/lib/db/mongo'

export const ACCESS_COOKIE_NAME = 'ledgerly_access_session'
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60
export const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000
export const RATE_LIMIT_WINDOW_MS = 60 * 1000
export const RATE_LIMIT_MAX_REQUESTS = 40

export interface RateLimitResult {
  allowed: boolean
  remaining: number
  retryAfterSeconds: number
}

export const extractClientIp = (headers: Headers): string => {
  const forwarded: string | null = headers.get('x-forwarded-for')
  if (forwarded) {
    return forwarded.split(',')[0]?.trim() || '127.0.0.1'
  }
  return headers.get('x-real-ip')?.trim() || '127.0.0.1'
}

export const checkRateLimit = async (ip: string): Promise<RateLimitResult> => {
  const nowMs: number = Date.now()
  const windowMinute: number = Math.floor(nowMs / RATE_LIMIT_WINDOW_MS)
  const windowEndMs: number = (windowMinute + 1) * RATE_LIMIT_WINDOW_MS
  const retryAfterSeconds: number = Math.max(
    1,
    Math.ceil((windowEndMs - nowMs) / 1000)
  )
  const key = `${ip}:${windowMinute}`

  try {
    const col = await getRateLimitsCollection()
    const doc = await col.findOneAndUpdate(
      { key },
      {
        $inc: { count: 1 },
        $setOnInsert: {
          key,
          ip,
          windowMinute,
          createdAt: new Date(nowMs),
          expiresAt: new Date(windowEndMs),
        },
      },
      { upsert: true, returnDocument: 'after' }
    )

    const currentCount: number = doc?.count ?? 1
    if (currentCount > RATE_LIMIT_MAX_REQUESTS) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds,
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, RATE_LIMIT_MAX_REQUESTS - currentCount),
      retryAfterSeconds: 0,
    }
  } catch {
    // When MONGODB_URI is not configured in local pre-DB check, allow request to reach auth check
    return {
      allowed: true,
      remaining: RATE_LIMIT_MAX_REQUESTS - 1,
      retryAfterSeconds: 0,
    }
  }
}

const getConfiguredAccessKey = (): string => {
  return process.env.APP_ACCESS_KEY?.trim() || ''
}

const computeHmacHex = (accessKey: string, payload: string): string => {
  return createHmac('sha256', accessKey).update(payload).digest('hex')
}

export const signSessionToken = (
  accessKey: string,
  expiresAtMs: number = Date.now() + SESSION_TTL_MS
): string => {
  const expiryStr = String(Math.floor(expiresAtMs))
  const signatureHex: string = computeHmacHex(
    accessKey.trim(),
    `ledgerly-session-v1:${expiryStr}`
  )
  return `${expiryStr}.${signatureHex}`
}

export const verifyAccessKey = (candidate: string): boolean => {
  const configured: string = getConfiguredAccessKey()
  if (!configured || !candidate) {
    return false
  }
  const bufA: Buffer = Buffer.from(
    computeHmacHex(configured, 'ledgerly-key-check-v1'),
    'utf8'
  )
  const bufB: Buffer = Buffer.from(
    computeHmacHex(candidate.trim(), 'ledgerly-key-check-v1'),
    'utf8'
  )
  if (bufA.length !== bufB.length) {
    return false
  }
  return timingSafeEqual(bufA, bufB)
}

export const verifySessionCookieValue = (
  cookieValue: string | undefined,
  nowMs: number = Date.now(),
  overrideAccessKey?: string
): boolean => {
  const configured: string = (overrideAccessKey ?? getConfiguredAccessKey()).trim()
  if (!configured || !cookieValue) {
    return false
  }

  const parts: string[] = cookieValue.split('.')
  if (parts.length !== 2) {
    return false
  }

  const [expiryStr, providedSigHex] = parts
  if (!/^\d+$/.test(expiryStr) || !/^[a-f0-9]{64}$/i.test(providedSigHex)) {
    return false
  }

  const expiresAtMs: number = Number(expiryStr)
  if (!Number.isFinite(expiresAtMs) || nowMs >= expiresAtMs) {
    return false
  }

  const expectedSigHex: string = computeHmacHex(
    configured,
    `ledgerly-session-v1:${expiryStr}`
  )
  const bufA: Buffer = Buffer.from(expectedSigHex, 'utf8')
  const bufB: Buffer = Buffer.from(providedSigHex.toLowerCase(), 'utf8')
  if (bufA.length !== bufB.length) {
    return false
  }

  return timingSafeEqual(bufA, bufB)
}
