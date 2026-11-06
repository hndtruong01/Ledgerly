// lib/rpc-queue.ts — RPC concurrency queue, 429 cooldowns, session chainId cache, in-flight deduplication, and per-address quota

export const MAX_CONCURRENT_REQUESTS = 2
export const REQUEST_SPACING_MS = 300
export const INITIAL_429_COOLDOWN_MS = 30_000
export const MAX_429_COOLDOWN_MS = 300_000
export const BALANCE_CACHE_TTL_MS = 60_000
export const HOURLY_CHECK_CAP = 60
export const HOURLY_WINDOW_MS = 3_600_000
export const WATCHLIST_COOLDOWN_MS = 120_000
const STRICT_MODE_DEDUPE_WINDOW_MS = 250

interface CooldownEntry { cooldownUntil: number; lastDurationMs: number }

export interface RpcNetworkLogEntry {
  seq: number; timestamp: string; url: string; httpMethod: 'POST' | 'GET'
  rpcMethods: string[]; batchSize: number; status: number; latencyMs: number
}

const endpointCooldownMap = new Map<string, CooldownEntry>()
const sessionChainIdCache = new Map<string, number>()
const inFlightAddressChecks = new Set<string>()
const quotaConsumedAtByAddress = new Map<string, number>()
let rpcNetworkLogs: RpcNetworkLogEntry[] = []
let rpcNetworkSeq = 0
let hourlyCheckTimestamps: number[] = []
let lastWatchlistRefreshMs = 0
let configuredHourlyCap: HourlyQuotaConfig = null

export type HourlyQuotaConfig = number | 'unlimited' | null
export type RpcErrorCause = 'rate_limited' | 'timeout' | 'bad_rpc'

export interface RpcErrorDetails {
  cause: RpcErrorCause
  statusCode: number | null
  message: string
}

export interface QuotaCheckOptions {
  customRpcUrl?: string
  customCap?: HourlyQuotaConfig
}

const normUrlKey = (url: string): string => url.trim().replace(/\/+$/, '').toLowerCase()
const normAddressKey = (chain: string, address: string): string => `${chain.trim().toLowerCase()}:${address.trim().toLowerCase()}`

export const getSessionCachedChainId = (url: string): number | null => sessionChainIdCache.get(normUrlKey(url)) ?? null
export const setSessionCachedChainId = (url: string, chainId: number): void => { sessionChainIdCache.set(normUrlKey(url), chainId) }

export const recordRpcHttpRequest = (entry: Omit<RpcNetworkLogEntry, 'seq' | 'timestamp'>): RpcNetworkLogEntry => {
  rpcNetworkSeq += 1
  const full: RpcNetworkLogEntry = { seq: rpcNetworkSeq, timestamp: new Date().toISOString(), ...entry }
  rpcNetworkLogs = [...rpcNetworkLogs.slice(-99), full]
  return full
}

export const getRpcNetworkLogs = (): RpcNetworkLogEntry[] => [...rpcNetworkLogs]
export const clearRpcNetworkLogs = (): void => { rpcNetworkLogs = []; rpcNetworkSeq = 0 }

export const setConfiguredHourlyCheckCap = (cap: HourlyQuotaConfig): void => { configuredHourlyCap = cap }
export const getConfiguredHourlyCheckCap = (): HourlyQuotaConfig => configuredHourlyCap

export const resolveEffectiveHourlyCap = (options?: QuotaCheckOptions): number | 'unlimited' => {
  const capOverride = options?.customCap !== undefined ? options.customCap : configuredHourlyCap
  if (capOverride === 'unlimited') return 'unlimited'
  if (typeof capOverride === 'number' && Number.isFinite(capOverride)) {
    return capOverride <= 0 ? 'unlimited' : Math.round(capOverride)
  }
  if (options?.customRpcUrl && options.customRpcUrl.trim().length > 0) return 'unlimited'
  return HOURLY_CHECK_CAP
}

export const getHourlyChecksRemaining = (options?: QuotaCheckOptions): number => {
  const cutoff = Date.now() - HOURLY_WINDOW_MS
  hourlyCheckTimestamps = hourlyCheckTimestamps.filter((ts) => ts > cutoff)
  const effectiveCap = resolveEffectiveHourlyCap(options)
  if (effectiveCap === 'unlimited') return Number.POSITIVE_INFINITY
  return Math.max(0, effectiveCap - hourlyCheckTimestamps.length)
}

export const hasAddressCheckQuota = (chain: string, address: string, options?: QuotaCheckOptions): boolean => {
  const addrKey = normAddressKey(chain, address)
  if (inFlightAddressChecks.has(`${addrKey}:native`) || inFlightAddressChecks.has(`${addrKey}:tokens`)) return true
  const lastQuotaMs = quotaConsumedAtByAddress.get(addrKey) ?? 0
  if (Date.now() - lastQuotaMs < STRICT_MODE_DEDUPE_WINDOW_MS) return true
  return getHourlyChecksRemaining(options) > 0
}

export const consumeHourlyChecks = (requestedCount: number, options?: QuotaCheckOptions): number => {
  const remaining = getHourlyChecksRemaining(options)
  if (!Number.isFinite(remaining)) return requestedCount
  const allowed = Math.max(0, Math.min(requestedCount, remaining)), now = Date.now()
  for (let i = 0; i < allowed; i += 1) hourlyCheckTimestamps.push(now)
  return allowed
}

export const consumeAddressCheckQuota = (chain: string, address: string, options?: QuotaCheckOptions): boolean => {
  const addrKey = normAddressKey(chain, address)
  const lastQuotaMs = quotaConsumedAtByAddress.get(addrKey) ?? 0
  if (Date.now() - lastQuotaMs < STRICT_MODE_DEDUPE_WINDOW_MS) return true
  if (consumeHourlyChecks(1, options) <= 0) return false
  quotaConsumedAtByAddress.set(addrKey, Date.now())
  return true
}

export const refundAddressCheckQuota = (chain: string, address: string): void => {
  quotaConsumedAtByAddress.delete(normAddressKey(chain, address))
  if (hourlyCheckTimestamps.length > 0) hourlyCheckTimestamps.pop()
}

export const classifyRpcError = (rawMessage: string): RpcErrorDetails => {
  const msg = rawMessage.trim() || 'RPC request failed'
  const statusMatch = msg.match(/\bHTTP\s+(\d{3})\b/i) ?? msg.match(/\b(429|408|500|502|503|504|400|401|403|404)\b/)
  const statusCode = statusMatch ? Number(statusMatch[1]) : (/abort|timed?\s*out/i.test(msg) ? 408 : null)
  if (statusCode === 429 || /429|rate limit|too many requests|cooldown/i.test(msg)) {
    return { cause: 'rate_limited', statusCode: statusCode ?? 429, message: msg }
  }
  if (statusCode === 408 || statusCode === 504 || /timeout|timed?\s*out|abort/i.test(msg)) {
    return { cause: 'timeout', statusCode: statusCode ?? 408, message: msg }
  }
  return { cause: 'bad_rpc', statusCode, message: msg }
}

export const isAddressCheckInFlight = (chain: string, address: string): boolean => {
  const addrKey = normAddressKey(chain, address)
  return inFlightAddressChecks.has(`${addrKey}:native`) || inFlightAddressChecks.has(`${addrKey}:tokens`)
}

export const dedupeAddressCheck = <T>(chain: string, address: string, includeTokens: boolean, run: () => Promise<T>): Promise<T> => {
  const key = `${normAddressKey(chain, address)}:${includeTokens ? 'tokens' : 'native'}`
  inFlightAddressChecks.add(key)
  return run().finally(() => { inFlightAddressChecks.delete(key) })
}

export const getWatchlistCooldownRemainingSec = (): number => {
  if (lastWatchlistRefreshMs === 0) return 0
  const elapsed = Date.now() - lastWatchlistRefreshMs
  return elapsed >= WATCHLIST_COOLDOWN_MS ? 0 : Math.ceil((WATCHLIST_COOLDOWN_MS - elapsed) / 1000)
}

export const markWatchlistRefreshStarted = (): void => { lastWatchlistRefreshMs = Date.now() }
export const clearAllRpcCooldowns = (): void => { endpointCooldownMap.clear() }

export const getActiveCooldownCount = (): number => {
  const now = Date.now(); let count = 0
  for (const entry of endpointCooldownMap.values()) if (entry.cooldownUntil > now) count += 1
  return count
}

export const recordEndpoint429 = (url: string): number => {
  const key = normUrlKey(url), existing = endpointCooldownMap.get(key)
  const nextDuration = existing ? Math.min(MAX_429_COOLDOWN_MS, existing.lastDurationMs * 2) : INITIAL_429_COOLDOWN_MS
  endpointCooldownMap.set(key, { cooldownUntil: Date.now() + nextDuration, lastDurationMs: nextDuration })
  return nextDuration
}

export const recordEndpointSuccess = (url: string): void => { endpointCooldownMap.delete(normUrlKey(url)) }
export const isEndpointCoolingDown = (url: string): boolean => {
  const entry = endpointCooldownMap.get(normUrlKey(url))
  return entry ? Date.now() < entry.cooldownUntil : false
}

export interface ChainCooldownStatus {
  allCoolingDown: boolean; availableEndpoints: string[]
  cooledEndpoints: Array<{ url: string; cooldownUntil: number; secondsLeft: number }>
  earliestRetryMs: number; secondsLeft: number; retryTimeFormatted: string | null
}

export const checkEndpointsCooldown = (urls: string[]): ChainCooldownStatus => {
  const available: string[] = [], cooled: Array<{ url: string; cooldownUntil: number; secondsLeft: number }> = [], now = Date.now()
  for (const url of urls) {
    const entry = endpointCooldownMap.get(normUrlKey(url))
    if (entry && entry.cooldownUntil > now) cooled.push({ url, cooldownUntil: entry.cooldownUntil, secondsLeft: Math.max(1, Math.ceil((entry.cooldownUntil - now) / 1000)) })
    else available.push(url)
  }
  if (available.length > 0 || cooled.length === 0) return { allCoolingDown: false, availableEndpoints: available, cooledEndpoints: cooled, earliestRetryMs: 0, secondsLeft: 0, retryTimeFormatted: null }
  const earliestRetryMs = Math.min(...cooled.map((c) => c.cooldownUntil)), secondsLeft = Math.max(1, Math.ceil((earliestRetryMs - now) / 1000))
  let retryTimeFormatted: string | null = null
  try { retryTimeFormatted = new Date(earliestRetryMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) } catch { retryTimeFormatted = `${secondsLeft}s` }
  return { allCoolingDown: true, availableEndpoints: [], cooledEndpoints: cooled, earliestRetryMs, secondsLeft, retryTimeFormatted }
}

export interface CachedWalletBalance {
  eth: string | null; ethRaw?: string | null; usdt: string | null; usdtRaw?: string | null
  usdc: string | null; usdcRaw?: string | null; updatedAt: string; fetchedAtMs: number
  endpointUsed: string | null; blockNumber: number | null; latencyMs: number | null
  tokensIncluded?: boolean; nonce?: number | null; hasCode?: boolean; txCount?: number | null; activityState?: 'Fresh' | 'Active'
}

const balanceCache = new Map<string, CachedWalletBalance>()

export const getCachedWalletBalance = (chain: string, address: string): { entry: CachedWalletBalance; isFresh: boolean } | null => {
  const entry = balanceCache.get(normAddressKey(chain, address))
  return entry ? { entry, isFresh: Date.now() - entry.fetchedAtMs < BALANCE_CACHE_TTL_MS } : null
}

export const setCachedWalletBalance = (chain: string, address: string, entry: CachedWalletBalance): void => {
  balanceCache.set(normAddressKey(chain, address), entry)
}

export const getAllCachedBalancesSnapshot = (): Array<{ key: string; entry: CachedWalletBalance; isFresh: boolean }> => {
  const now = Date.now()
  return Array.from(balanceCache.entries()).map(([key, entry]) => ({ key, entry, isFresh: now - entry.fetchedAtMs < BALANCE_CACHE_TTL_MS }))
}

const pendingQueue: Array<() => Promise<void>> = []
let activeCount = 0
let lastStartTimestamp = 0
let drainTimer: ReturnType<typeof setTimeout> | null = null

const drainQueue = (): void => {
  if (drainTimer) { clearTimeout(drainTimer); drainTimer = null }
  if (activeCount >= MAX_CONCURRENT_REQUESTS || pendingQueue.length === 0) return
  const elapsed = Date.now() - lastStartTimestamp
  if (elapsed < REQUEST_SPACING_MS) { drainTimer = setTimeout(drainQueue, REQUEST_SPACING_MS - elapsed); return }
  const nextTask = pendingQueue.shift(); if (!nextTask) return
  activeCount += 1; lastStartTimestamp = Date.now()
  void nextTask().finally(() => { activeCount -= 1; drainQueue() })
  if (activeCount < MAX_CONCURRENT_REQUESTS && pendingQueue.length > 0) drainTimer = setTimeout(drainQueue, REQUEST_SPACING_MS)
}

export const enqueueBalanceRequest = <T>(run: () => Promise<T>): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    pendingQueue.push(() => run().then(resolve, reject))
    drainQueue()
  })
