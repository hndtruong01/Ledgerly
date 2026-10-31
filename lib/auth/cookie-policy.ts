// lib/auth/cookie-policy.ts — Session cookie SameSite/Secure policy and CSRF Origin-header verification for AI Studio preview iframe vs production
import type { NextRequest } from 'next/server'

export const SESSION_COOKIE_NAME = 'ledgerly_session'
export const SESSION_TTL_DAYS = 30
export const SESSION_TTL_SECONDS = SESSION_TTL_DAYS * 24 * 60 * 60

export interface SessionCookieAttributes {
  name: string
  value: string
  httpOnly: true
  sameSite: 'strict' | 'none'
  secure: boolean
  path: '/'
  maxAge: number
  expires: Date
}

export interface CookieEnvironmentDiagnosis {
  isAiStudioPreview: boolean
  isHttps: boolean
  plainHttpIframeBlocker: boolean
  effectiveOrigin: string | null
  requestHost: string
  requestProto: 'http' | 'https'
  cookieSameSite: 'strict' | 'none'
  cookieSecure: boolean
}

const AI_STUDIO_PREVIEW_HOST_REGEX = /^ais-(?:dev|pre)-[a-z0-9-]+-\d+\.[a-z0-9-]+\.run\.app$/i
const AI_STUDIO_PARENT_HOST_REGEX = /^(?:[a-z0-9-]+\.)*aistudio\.google\.com$/i

const parseUrlSafe = (raw: string | null | undefined): URL | null => {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    return new URL(trimmed)
  } catch {
    return null
  }
}

const normalizeHost = (raw: string | null | undefined): string => {
  if (!raw) return ''
  return raw.split(',')[0].trim().toLowerCase()
}

export const getRequestHost = (req: NextRequest): string => {
  const forwardedHost = normalizeHost(req.headers.get('x-forwarded-host'))
  if (forwardedHost) return forwardedHost
  const hostHeader = normalizeHost(req.headers.get('host'))
  if (hostHeader) return hostHeader
  return req.nextUrl.host.toLowerCase()
}

export const getRequestProtocol = (req: NextRequest): 'http' | 'https' => {
  const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase()
  if (forwardedProto === 'https') return 'https'
  if (forwardedProto === 'http') return 'http'
  const originUrl = parseUrlSafe(req.headers.get('origin'))
  if (originUrl?.protocol === 'https:') return 'https'
  if (req.nextUrl.protocol === 'https:') return 'https'
  return 'http'
}

export const isAiStudioPreviewHost = (hostOrOrigin: string | null | undefined): boolean => {
  if (!hostOrOrigin) return false
  const trimmed = hostOrOrigin.trim()
  if (!trimmed) return false
  const parsed = parseUrlSafe(trimmed)
  const hostname = (parsed ? parsed.hostname : trimmed.replace(/:\d+$/, '')).toLowerCase()
  if (AI_STUDIO_PREVIEW_HOST_REGEX.test(hostname)) return true

  const configuredPreview = parseUrlSafe(process.env.PREVIEW_ORIGIN)
  if (configuredPreview) {
    if (parsed && parsed.origin.toLowerCase() === configuredPreview.origin.toLowerCase()) return true
    if (hostname === configuredPreview.hostname.toLowerCase()) return true
  } else if (process.env.PREVIEW_ORIGIN) {
    const rawPreviewHost = process.env.PREVIEW_ORIGIN.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
    if (rawPreviewHost && hostname === rawPreviewHost.replace(/:\d+$/, '')) return true
  }

  return false
}

export const diagnoseCookieEnvironment = (req: NextRequest): CookieEnvironmentDiagnosis => {
  const requestHost = getRequestHost(req)
  const requestProto = getRequestProtocol(req)
  const originHeader = req.headers.get('origin')
  const refererHeader = req.headers.get('referer')
  const originUrl = parseUrlSafe(originHeader)
  const refererUrl = parseUrlSafe(refererHeader)

  const matchesPreviewOrigin =
    isAiStudioPreviewHost(originHeader) ||
    isAiStudioPreviewHost(refererHeader) ||
    isAiStudioPreviewHost(requestHost) ||
    Boolean(refererUrl && AI_STUDIO_PARENT_HOST_REGEX.test(refererUrl.hostname))

  const isHttps = requestProto === 'https' || originUrl?.protocol === 'https:'
  const plainHttpIframeBlocker = matchesPreviewOrigin && !isHttps

  // Never set SameSite=None without Secure=true.
  // Only enable SameSite=None; Secure when in the AI Studio preview environment over HTTPS.
  const useCrossSiteIframeCookie = matchesPreviewOrigin && isHttps
  const cookieSameSite: 'strict' | 'none' = useCrossSiteIframeCookie ? 'none' : 'strict'
  const cookieSecure: boolean = useCrossSiteIframeCookie ? true : process.env.NODE_ENV === 'production'

  return {
    isAiStudioPreview: matchesPreviewOrigin,
    isHttps,
    plainHttpIframeBlocker,
    effectiveOrigin: originUrl?.origin ?? (requestHost ? `${requestProto}://${requestHost}` : null),
    requestHost,
    requestProto,
    cookieSameSite,
    cookieSecure,
  }
}

export const buildSessionCookieAttributes = (
  req: NextRequest,
  sessionToken: string,
  maxAgeSeconds: number = SESSION_TTL_SECONDS
): SessionCookieAttributes => {
  const diag = diagnoseCookieEnvironment(req)
  const isClearing = maxAgeSeconds <= 0 || sessionToken === ''
  return {
    name: SESSION_COOKIE_NAME,
    value: isClearing ? '' : sessionToken,
    httpOnly: true,
    sameSite: diag.cookieSameSite,
    secure: diag.cookieSecure,
    path: '/',
    maxAge: isClearing ? 0 : maxAgeSeconds,
    expires: isClearing ? new Date(0) : new Date(Date.now() + maxAgeSeconds * 1000),
  }
}

export const verifyCsrfOrigin = (req: NextRequest): { ok: true } | { ok: false; error: string } => {
  const originHeader = req.headers.get('origin')?.trim()
  const refererHeader = req.headers.get('referer')?.trim()

  // Same-origin server-side calls (e.g. middleware token redemption) that do not send Origin/Referer
  if (!originHeader && !refererHeader) {
    return { ok: true }
  }

  const candidateUrl = parseUrlSafe(originHeader || refererHeader)
  if (!candidateUrl) {
    return { ok: false, error: 'Forbidden: Malformed Origin or Referer header' }
  }

  const requestHost = getRequestHost(req)
  const candidateHost = candidateUrl.host.toLowerCase()
  const candidateHostname = candidateUrl.hostname.toLowerCase()

  const allowedHosts = new Set<string>()
  if (requestHost) {
    allowedHosts.add(requestHost)
    allowedHosts.add(requestHost.replace(/:\d+$/, ''))
  }

  const appUrlParsed = parseUrlSafe(process.env.APP_URL)
  if (appUrlParsed) {
    allowedHosts.add(appUrlParsed.host.toLowerCase())
    allowedHosts.add(appUrlParsed.hostname.toLowerCase())
  }

  const previewOriginParsed = parseUrlSafe(process.env.PREVIEW_ORIGIN)
  if (previewOriginParsed) {
    allowedHosts.add(previewOriginParsed.host.toLowerCase())
    allowedHosts.add(previewOriginParsed.hostname.toLowerCase())
  }

  if (allowedHosts.has(candidateHost) || allowedHosts.has(candidateHostname)) {
    return { ok: true }
  }

  // Allow AI Studio preview host when both the request and Origin belong to the same AI Studio preview deployment
  if (isAiStudioPreviewHost(candidateUrl.origin) && isAiStudioPreviewHost(requestHost) && candidateHostname === requestHost.replace(/:\d+$/, '')) {
    return { ok: true }
  }

  return {
    ok: false,
    error: `Forbidden: Cross-origin request from '${candidateUrl.origin}' rejected by CSRF protection`,
  }
}
