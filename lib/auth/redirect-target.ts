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

const isSecretQueryEntry = (pathname: string, key: string, value: string): boolean => {
  const lower = key.toLowerCase()
  if (lower === 'words' && pathname === '/wordlist' && (value === '12' || value === '24')) {
    return false
  }
  return AUTH_SECRET_PARAM_KEYS.has(lower)
}

export const hasSecretQueryParams = (parsed: URL): boolean => {
  let found = false
  parsed.searchParams.forEach((value, key) => {
    if (isSecretQueryEntry(parsed.pathname, key, value)) found = true
  })
  return found
}

export const stripSecretsFromTargetUrl = (parsed: URL): void => {
  const keysToDelete: string[] = []
  parsed.searchParams.forEach((value, key) => {
    if (isSecretQueryEntry(parsed.pathname, key, value)) {
      keysToDelete.push(key)
    }
  })
  for (const key of keysToDelete) {
    parsed.searchParams.delete(key)
  }
}

const SECRET_HASH_PATTERN = /(?:^|[#&?])(?:token|passcode|session|auth|bearer|api_?key|wif|priv(?:ate)?key|xprv|seed|seeds|mnemonic|phrase|passphrase|secret)=/i

export const isSafeHashFragment = (rawHash: string | null | undefined): boolean => {
  if (!rawHash || !rawHash.startsWith('#')) return false
  return !SECRET_HASH_PATTERN.test(rawHash)
}

export const appendSafeHashIfPresent = (target: string, rawHash: string | null | undefined): string => {
  if (!rawHash || target.includes('#') || !isSafeHashFragment(rawHash)) return target
  return `${target}${rawHash}`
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
    const safeHash = isSafeHashFragment(parsed.hash) ? parsed.hash : ''
    return `${parsed.pathname}${parsed.search}${safeHash}`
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
