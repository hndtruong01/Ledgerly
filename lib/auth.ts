// lib/auth.ts — Single-user APP_ACCESS_KEY cookie verification and per-IP sliding window rate limiter for Ledgerly

import { createHmac, timingSafeEqual } from 'crypto'

export const ACCESS_COOKIE_NAME = 'ledgerly_access_session'
const RATE_LIMIT_WINDOW_MS = 60 * 1000
const RATE_LIMIT_MAX_REQUESTS = 40

interface RateBucket {
  timestamps: number[]
}

const ipBuckets = new Map<string, RateBucket>()

export const extractClientIp = (headers: Headers): string => {
  const forwarded: string | null = headers.get('x-forwarded-for')
  if (forwarded) {
    const first: string = forwarded.split(',')[0]?.trim() || '127.0.0.1'
    return first
  }
  return headers.get('x-real-ip')?.trim() || '127.0.0.1'
}

export const checkRateLimit = (
  ip: string
): {
  allowed: boolean
  remaining: number
  retryAfterSeconds: number
} => {
  const now: number = Date.now()
  const cutoff: number = now - RATE_LIMIT_WINDOW_MS
  const existing: RateBucket = ipBuckets.get(ip) ?? { timestamps: [] }
  const active: number[] = existing.timestamps.filter((t) => t > cutoff)

  if (active.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest: number = active[0] ?? now
    const retryAfterSeconds: number = Math.max(
      1,
      Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000)
    )
    ipBuckets.set(ip, { timestamps: active })
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    }
  }

  active.push(now)
  ipBuckets.set(ip, { timestamps: active })
  return {
    allowed: true,
    remaining: Math.max(0, RATE_LIMIT_MAX_REQUESTS - active.length),
    retryAfterSeconds: 0,
  }
}

const getConfiguredAccessKey = (): string => {
  return process.env.APP_ACCESS_KEY?.trim() || ''
}

export const computeSessionToken = (accessKey: string): string => {
  return createHmac('sha256', accessKey)
    .update('ledgerly-authenticated-single-user-v1')
    .digest('hex')
}

export const verifyAccessKey = (candidate: string): boolean => {
  const configured: string = getConfiguredAccessKey()
  if (!configured || !candidate) {
    return false
  }
  const bufA: Buffer = Buffer.from(computeSessionToken(configured), 'utf8')
  const bufB: Buffer = Buffer.from(computeSessionToken(candidate.trim()), 'utf8')
  if (bufA.length !== bufB.length) {
    return false
  }
  return timingSafeEqual(bufA, bufB)
}

export const verifySessionCookieValue = (
  cookieValue: string | undefined
): boolean => {
  const configured: string = getConfiguredAccessKey()
  if (!configured || !cookieValue) {
    return false
  }
  const expected: string = computeSessionToken(configured)
  const bufA: Buffer = Buffer.from(expected, 'utf8')
  const bufB: Buffer = Buffer.from(cookieValue, 'utf8')
  if (bufA.length !== bufB.length) {
    return false
  }
  return timingSafeEqual(bufA, bufB)
}
