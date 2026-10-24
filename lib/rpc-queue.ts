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

interface CooldownEntry {
  cooldownUntil: number
  lastDurationMs: number
}

export interface RpcNetworkLogEntry {
  seq: number
  timestamp: string
  url: string
  httpMethod: 'POST' | 'GET'
  rpcMethods: string[]
  batchSize: number
  status: number
  latencyMs: number
}

const endpointCooldownMap = new Map<string, CooldownEntry>()
const sessionChainIdCache = new Map<string, number>()
const inFlightAddressChecks = new Map<string, Promise<unknown>>()
const recentCompletedChecks = new Map<string, { finishedAt: number; result: unknown }>()
const quotaConsumedAtByAddress = new Map<string, number>()
let rpcNetworkLogs: RpcNetworkLogEntry[] = []
let rpcNetworkSeq = 0
let hourlyCheckTimestamps: number[] = []
let lastWatchlistRefreshMs = 0

const normUrlKey = (url: string): string => url.trim().replace(/\/+$/, '').toLowerCase()
const normAddressKey = (chain: string, address: string): string => `${chain.trim().toLowerCase()}:${address.trim().toLowerCase()}`

export const getSessionCachedChainId = (url: string): number | null =>
  sessionChainIdCache.get(normUrlKey(url)) ?? null

export const setSessionCachedChainId = (url: string, chainId: number): void => {
  sessionChainIdCache.set(normUrlKey(url), chainId)
}

export const recordRpcHttpRequest = (entry: Omit<RpcNetworkLogEntry, 'seq' | 'timestamp'>): RpcNetworkLogEntry => {
  rpcNetworkSeq += 1
  const full: RpcNetworkLogEntry = { seq: rpcNetworkSeq, timestamp: new Date().toISOString(), ...entry }
  rpcNetworkLogs = [...rpcNetworkLogs.slice(-99), full]
  return full
}

export const getRpcNetworkLogs = (): RpcNetworkLogEntry[] => [...rpcNetworkLogs]
export const clearRpcNetworkLogs = (): void => { rpcNetworkLogs = []; rpcNetworkSeq = 0 }

export const getHourlyChecksRemaining = (): number => {
  const cutoff = Date.now() - HOURLY_WINDOW_MS
  hourlyCheckTimestamps = hourlyCheckTimestamps.filter((ts) => ts > cutoff)
  return Math.max(0, HOURLY_CHECK_CAP - hourlyCheckTimestamps.length)
}

export const consumeHourlyChecks = (requestedCount: number): number => {
  const remaining = getHourlyChecksRemaining()
  const allowed = Math.max(0, Math.min(requestedCount, remaining))
  const now = Date.now()
  for (let i = 0; i < allowed; i += 1) hourlyCheckTimestamps.push(now)
  return allowed
}

export const consumeAddressCheckQuota = (chain: string, address: string): boolean => {
  const addrKey = normAddressKey(chain, address)
  if (inFlightAddressChecks.has(`${addrKey}:native`) || inFlightAddressChecks.has(`${addrKey}:tokens`)) return true
  const lastQuotaMs = quotaConsumedAtByAddress.get(addrKey) ?? 0
  if (Date.now() - lastQuotaMs < STRICT_MODE_DEDUPE_WINDOW_MS) return true
  if (consumeHourlyChecks(1) <= 0) return false
  quotaConsumedAtByAddress.set(addrKey, Date.now())
  return true
}

export const isAddressCheckInFlight = (chain: string, address: string): boolean => {
  const addrKey = normAddressKey(chain, address)
  return inFlightAddressChecks.has(`${addrKey}:native`) || inFlightAddressChecks.has(`${addrKey}:tokens`)
}

export const dedupeAddressCheck = <T>(
  chain: string,
  address: string,
  includeTokens: boolean,
  run: () => Promise<T>
): Promise<T> => {
  const key = `${normAddressKey(chain, address)}:${includeTokens ? 'tokens' : 'native'}`
  const existing = inFlightAddressChecks.get(key)
  if (existing) return existing as Promise<T>

  const recent = recentCompletedChecks.get(key)
  if (recent && Date.now() - recent.finishedAt < STRICT_MODE_DEDUPE_WINDOW_MS) {
    return Promise.resolve(recent.result as T)
  }

  const promise = run()
    .then((res) => {
      recentCompletedChecks.set(key, { finishedAt: Date.now(), result: res })
      return res
    })
    .finally(() => {
      inFlightAddressChecks.delete(key)
    })

  inFlightAddressChecks.set(key, promise)
  return promise
}

export const getWatchlistCooldownRemainingSec = (): number => {
  if (lastWatchlistRefreshMs === 0) return 0
  const elapsed = Date.now() - lastWatchlistRefreshMs
  return elapsed >= WATCHLIST_COOLDOWN_MS ? 0 : Math.ceil((WATCHLIST_COOLDOWN_MS - elapsed) / 1000)
}

export const markWatchlistRefreshStarted = (): void => { lastWatchlistRefreshMs = Date.now() }
export const clearAllRpcCooldowns = (): void => { endpointCooldownMap.clear() }

export const getActiveCooldownCount = (): number => {
  const now = Date.now()
  let count = 0
  for (const entry of endpointCooldownMap.values()) if (entry.cooldownUntil > now) count += 1
  return count
}

export const recordEndpoint429 = (url: string): number => {
  const key = normUrlKey(url)
  const existing = endpointCooldownMap.get(key)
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
  allCoolingDown: boolean
  availableEndpoints: string[]
  cooledEndpoints: Array<{ url: string; cooldownUntil: number; secondsLeft: number }>
  earliestRetryMs: number
  secondsLeft: number
  retryTimeFormatted: string | null
}

export const checkEndpointsCooldown = (urls: string[]): ChainCooldownStatus => {
  const available: string[] = []
  const cooled: Array<{ url: string; cooldownUntil: number; secondsLeft: number }> = []
  const now = Date.now()

  for (const url of urls) {
    const entry = endpointCooldownMap.get(normUrlKey(url))
    if (entry && entry.cooldownUntil > now) {
      cooled.push({ url, cooldownUntil: entry.cooldownUntil, secondsLeft: Math.max(1, Math.ceil((entry.cooldownUntil - now) / 1000)) })
    } else available.push(url)
  }

  if (available.length > 0 || cooled.length === 0) {
    return { allCoolingDown: false, availableEndpoints: available, cooledEndpoints: cooled, earliestRetryMs: 0, secondsLeft: 0, retryTimeFormatted: null }
  }

  const earliestRetryMs = Math.min(...cooled.map((c) => c.cooldownUntil))
  const secondsLeft = Math.max(1, Math.ceil((earliestRetryMs - now) / 1000))
  let retryTimeFormatted: string | null = null
  try { retryTimeFormatted = new Date(earliestRetryMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) }
  catch { retryTimeFormatted = `${secondsLeft}s` }
  return { allCoolingDown: true, availableEndpoints: [], cooledEndpoints: cooled, earliestRetryMs, secondsLeft, retryTimeFormatted }
}

export interface CachedWalletBalance {
  eth: string | null; ethRaw?: string | null; usdt: string | null; usdtRaw?: string | null
  usdc: string | null; usdcRaw?: string | null; updatedAt: string; fetchedAtMs: number
  endpointUsed: string | null; blockNumber: number | null; latencyMs: number | null
  tokensIncluded?: boolean
}

const balanceCache = new Map<string, CachedWalletBalance>()

export const getCachedWalletBalance = (
  chain: string,
  address: string
): { entry: CachedWalletBalance; isFresh: boolean } | null => {
  const entry = balanceCache.get(normAddressKey(chain, address))
  if (!entry) return null
  return { entry, isFresh: Date.now() - entry.fetchedAtMs < BALANCE_CACHE_TTL_MS }
}

export const setCachedWalletBalance = (chain: string, address: string, entry: CachedWalletBalance): void => {
  balanceCache.set(normAddressKey(chain, address), entry)
}

export const getAllCachedBalancesSnapshot = (): Array<{ key: string; entry: CachedWalletBalance; isFresh: boolean }> => {
  const now = Date.now()
  return Array.from(balanceCache.entries()).map(([key, entry]) => ({
    key, entry, isFresh: now - entry.fetchedAtMs < BALANCE_CACHE_TTL_MS,
  }))
}

interface QueuedTask<T> {
  run: () => Promise<T>
  resolve: (value: T) => void
  reject: (reason?: unknown) => void
}

const pendingQueue: Array<QueuedTask<unknown>> = []
let activeCount = 0
let lastStartTimestamp = 0
let drainTimer: ReturnType<typeof setTimeout> | null = null

const drainQueue = (): void => {
  if (drainTimer) { clearTimeout(drainTimer); drainTimer = null }
  if (activeCount >= MAX_CONCURRENT_REQUESTS || pendingQueue.length === 0) return

  const elapsed = Date.now() - lastStartTimestamp
  if (elapsed < REQUEST_SPACING_MS) {
    drainTimer = setTimeout(drainQueue, REQUEST_SPACING_MS - elapsed)
    return
  }

  const nextTask = pendingQueue.shift()
  if (!nextTask) return

  activeCount += 1
  lastStartTimestamp = Date.now()
  void nextTask.run().then((res) => nextTask.resolve(res)).catch((err) => nextTask.reject(err)).finally(() => { activeCount -= 1; drainQueue() })

  if (activeCount < MAX_CONCURRENT_REQUESTS && pendingQueue.length > 0) {
    drainTimer = setTimeout(drainQueue, REQUEST_SPACING_MS)
  }
}

export const enqueueBalanceRequest = <T>(run: () => Promise<T>): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    pendingQueue.push({ run: run as () => Promise<unknown>, resolve: resolve as (val: unknown) => void, reject })
    drainQueue()
  })
