// lib/vanity-autostart-guard.ts — Auth-gated autostart verification, canonical link signature, and one-shot refresh/duplicate-open guard
import {
  clearAutostartFromUrl,
  clampAutostartDelay,
  DEFAULT_AUTOSTART_DELAY_SECONDS,
  parseAutostartQueryParams,
} from '@/lib/autostart-manager'
import { stripSecretsFromTargetUrl } from '@/lib/auth/redirect-target'
import { loadAutomationSettings } from '@/lib/settings-sync'

export const AUTOSTART_SESSION_CONSUMED_KEY = 'ledgerly.vanity.autostart.consumed.session.v1'
export const AUTOSTART_LOCAL_CLAIMS_KEY = 'ledgerly.vanity.autostart.claims.local.v1'
export const AUTOSTART_DUPLICATE_WINDOW_MS = 30 * 60 * 1000
const STRICT_MODE_CACHE_WINDOW_MS = 2_000

export interface StorageLike { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void }
export interface AutostartClaimResult { requested: boolean; blockedReason: 'refresh' | 'duplicate' | null; delay: number; hasExplicitDelay: boolean; signature: string }
export interface VerifiedAutostartSettings { authenticated: boolean; allowLinkAutostart: boolean; autostartDelaySeconds: number }

interface LocalClaimEntry { claimedAt: number; active: boolean }
interface StrictModeCacheEntry { pathname: string; signature: string; rawSearch: string; cleanedSearch: string; decidedAt: number; result: AutostartClaimResult }

let strictModeCache: StrictModeCacheEntry | null = null
export const clearVanityAutostartStrictCache = (): void => { strictModeCache = null }
export const resetVanityAutostartMemoryForTests = (): void => { strictModeCache = null }

const buildCleanedSearch = (pathname: string, search: string): string => {
  const normalized = search.startsWith('?') || search === '' ? search : `?${search}`
  const parsed = new URL(`${pathname}${normalized}`, 'https://ledgerly.local')
  parsed.searchParams.delete('autostart')
  parsed.searchParams.delete('delay')
  return parsed.search
}

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v))

export const buildVanityAutostartSignature = (pathname: string, search: string): string => {
  const normalized = search.startsWith('?') || search === '' ? search : `?${search}`
  const parsed = new URL(`${pathname}${normalized}`, 'https://ledgerly.local')
  stripSecretsFromTargetUrl(parsed)
  parsed.searchParams.delete('token')
  const entries = Array.from(parsed.searchParams.entries()).sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])))
  const canonical = new URLSearchParams()
  for (const [k, v] of entries) canonical.append(k, v)
  const qs = canonical.toString()
  return qs ? `${parsed.pathname}?${qs}` : parsed.pathname
}

export const detectNavigationType = (): string => {
  if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') return 'navigate'
  const entries = performance.getEntriesByType('navigation')
  const first: unknown = Array.isArray(entries) && entries.length > 0 ? entries[0] : null
  return isRecord(first) && typeof first.type === 'string' ? first.type : 'navigate'
}

const readSessionConsumed = (storage: StorageLike | null): Record<string, number> => {
  if (!storage) return {}
  try {
    const raw = storage.getItem(AUTOSTART_SESSION_CONSUMED_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : null
    if (!isRecord(parsed)) return {}
    const out: Record<string, number> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = v
    }
    return out
  } catch { return {} }
}

const writeSessionConsumed = (storage: StorageLike | null, sig: string, nowMs: number): void => {
  if (!storage || !sig) return
  try {
    const map = { ...readSessionConsumed(storage), [sig]: nowMs }
    const pruned = Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 40)
    storage.setItem(AUTOSTART_SESSION_CONSUMED_KEY, JSON.stringify(Object.fromEntries(pruned)))
  } catch {}
}

const readLocalClaims = (storage: StorageLike | null, nowMs: number): Record<string, LocalClaimEntry> => {
  if (!storage) return {}
  try {
    const raw = storage.getItem(AUTOSTART_LOCAL_CLAIMS_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : null
    if (!isRecord(parsed)) return {}
    const out: Record<string, LocalClaimEntry> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (!isRecord(v)) continue
      const claimedAt = typeof v.claimedAt === 'number' && Number.isFinite(v.claimedAt) ? v.claimedAt : 0
      const active = typeof v.active === 'boolean' ? v.active : false
      if (active || nowMs - claimedAt < AUTOSTART_DUPLICATE_WINDOW_MS) out[k] = { claimedAt, active }
    }
    return out
  } catch { return {} }
}

const writeLocalClaim = (storage: StorageLike | null, sig: string, entry: LocalClaimEntry, nowMs: number): void => {
  if (!storage || !sig) return
  try {
    const map = { ...readLocalClaims(storage, nowMs), [sig]: entry }
    const pruned = Object.entries(map).sort((a, b) => b[1].claimedAt - a[1].claimedAt).slice(0, 40)
    storage.setItem(AUTOSTART_LOCAL_CLAIMS_KEY, JSON.stringify(Object.fromEntries(pruned)))
  } catch {}
}

export const claimVanityAutostartOnLoad = (options?: {
  pathname?: string
  search?: string
  navigationType?: string
  sessionStorage?: StorageLike | null
  localStorage?: StorageLike | null
  nowMs?: number
  clearUrlFn?: () => void
}): AutostartClaimResult => {
  const pathname = options?.pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/vanity')
  const search = options?.search ?? (typeof window !== 'undefined' ? window.location.search : '')
  const nowMs = options?.nowMs ?? Date.now()
  const sessStore = options?.sessionStorage !== undefined ? options.sessionStorage : (typeof window !== 'undefined' ? window.sessionStorage : null)
  const locStore = options?.localStorage !== undefined ? options.localStorage : (typeof window !== 'undefined' ? window.localStorage : null)
  const parsedQuery = parseAutostartQueryParams(new URLSearchParams(search))
  const hasExplicitDelay = Boolean(parsedQuery.hasExplicitDelay)

  if (!parsedQuery.autostart) {
    if (
      strictModeCache &&
      strictModeCache.pathname === pathname &&
      strictModeCache.cleanedSearch === buildCleanedSearch(pathname, search) &&
      strictModeCache.result.requested &&
      nowMs - strictModeCache.decidedAt < STRICT_MODE_CACHE_WINDOW_MS
    ) {
      writeLocalClaim(locStore, strictModeCache.signature, { claimedAt: strictModeCache.decidedAt, active: true }, nowMs)
      return strictModeCache.result
    }
    return { requested: false, blockedReason: null, delay: parsedQuery.delay, hasExplicitDelay, signature: '' }
  }

  const signature = buildVanityAutostartSignature(pathname, search)
  const cleanedSearch = buildCleanedSearch(pathname, search)
  if (strictModeCache && strictModeCache.signature === signature && strictModeCache.rawSearch === search && nowMs - strictModeCache.decidedAt < STRICT_MODE_CACHE_WINDOW_MS) {
    if (strictModeCache.result.requested) {
      writeLocalClaim(locStore, signature, { claimedAt: strictModeCache.decidedAt, active: true }, nowMs)
    }
    return strictModeCache.result
  }

  ;(options?.clearUrlFn ?? clearAutostartFromUrl)()
  const navType = options?.navigationType ?? detectNavigationType()

  if (navType === 'reload' || navType === 'back_forward' || signature in readSessionConsumed(sessStore)) {
    const blocked: AutostartClaimResult = { requested: false, blockedReason: 'refresh', delay: parsedQuery.delay, hasExplicitDelay, signature }
    strictModeCache = { pathname, signature, rawSearch: search, cleanedSearch, decidedAt: nowMs, result: blocked }
    return blocked
  }

  if (signature in readLocalClaims(locStore, nowMs)) {
    writeSessionConsumed(sessStore, signature, nowMs)
    const blocked: AutostartClaimResult = { requested: false, blockedReason: 'duplicate', delay: parsedQuery.delay, hasExplicitDelay, signature }
    strictModeCache = { pathname, signature, rawSearch: search, cleanedSearch, decidedAt: nowMs, result: blocked }
    return blocked
  }

  writeSessionConsumed(sessStore, signature, nowMs)
  writeLocalClaim(locStore, signature, { claimedAt: nowMs, active: true }, nowMs)
  const claimed: AutostartClaimResult = { requested: true, blockedReason: null, delay: parsedQuery.delay, hasExplicitDelay, signature }
  strictModeCache = { pathname, signature, rawSearch: search, cleanedSearch, decidedAt: nowMs, result: claimed }
  return claimed
}

export const markVanityAutostartInactive = (
  signature: string,
  localStorageOverride?: StorageLike | null,
  nowMs: number = Date.now()
): void => {
  if (!signature) return
  const locStore = localStorageOverride !== undefined ? localStorageOverride : (typeof window !== 'undefined' ? window.localStorage : null)
  const existing = readLocalClaims(locStore, nowMs)[signature]
  if (existing) writeLocalClaim(locStore, signature, { claimedAt: existing.claimedAt, active: false }, nowMs)
}

export const verifyAuthAndLoadAutostartSettings = async (fetchFn: typeof fetch = fetch): Promise<VerifiedAutostartSettings> => {
  try {
    const authRes = await fetchFn('/api/auth/session', { method: 'GET', credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } })
    const authRaw: unknown = await authRes.json().catch(() => null)
    const authenticated = Boolean(authRes.ok && isRecord(authRaw) && authRaw.authenticated === true)
    if (!authenticated) {
      return { authenticated: false, allowLinkAutostart: false, autostartDelaySeconds: DEFAULT_AUTOSTART_DELAY_SECONDS }
    }
    const settings = await loadAutomationSettings()
    return {
      authenticated: true,
      allowLinkAutostart: settings.allowLinkAutostart,
      autostartDelaySeconds: clampAutostartDelay(settings.autostartDelaySeconds),
    }
  } catch {
    return { authenticated: false, allowLinkAutostart: false, autostartDelaySeconds: DEFAULT_AUTOSTART_DELAY_SECONDS }
  }
}
