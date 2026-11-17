// lib/auth/redirect-target.ts — Safe relative login redirect sanitization preserving path/query/hash and stripping secret query parameters
import { SECRET_KEY_DENYLIST } from '@/lib/url-state/schemas'

const AUTH_SECRET_PARAM_KEYS = new Set<string>([
  'token',
  'passcode',
  'session',
  'auth',
  'bearer',
  'api_key',
  'apikey',
  'wif',
  'privkey',
  'xprv',
  ...SECRET_KEY_DENYLIST,
])

export const stripSecretsFromTargetUrl = (parsed: URL): void => {
  const keysToDelete: string[] = []
  parsed.searchParams.forEach((value, key) => {
    const lower = key.toLowerCase()
    if (lower === 'words' && parsed.pathname === '/wordlist' && (value === '12' || value === '24')) {
      return
    }
    if (AUTH_SECRET_PARAM_KEYS.has(lower)) {
      keysToDelete.push(key)
    }
  })
  for (const key of keysToDelete) {
    parsed.searchParams.delete(key)
  }
}

export const sanitizeRedirectTarget = (rawNext: string | null | undefined): string => {
  if (!rawNext) return '/wallets'
  const trimmed = rawNext.trim()
  if (
    !trimmed ||
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    trimmed === '/' ||
    trimmed.startsWith('/login') ||
    trimmed.startsWith('/api/')
  ) {
    return '/wallets'
  }
  try {
    const parsed = new URL(trimmed, 'https://ledgerly.local')
    if (parsed.origin !== 'https://ledgerly.local') return '/wallets'
    if (
      !parsed.pathname.startsWith('/') ||
      parsed.pathname === '/' ||
      parsed.pathname.startsWith('/login') ||
      parsed.pathname.startsWith('/api/')
    ) {
      return '/wallets'
    }
    stripSecretsFromTargetUrl(parsed)
    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    return '/wallets'
  }
}

export const buildLoginRedirectUrl = (reqUrl: string, rawTarget: string): URL => {
  const loginUrl = new URL('/login', reqUrl)
  const safeTarget = sanitizeRedirectTarget(rawTarget)
  loginUrl.searchParams.set('next', safeTarget)
  return loginUrl
}
