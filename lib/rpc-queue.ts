// lib/rpc-queue.ts — RPC concurrency queue (2 concurrent, 300ms spacing), 429 cooldowns, and 60s balance cache

export const MAX_CONCURRENT_REQUESTS = 2
export const REQUEST_SPACING_MS = 300
export const INITIAL_429_COOLDOWN_MS = 30_000
export const MAX_429_COOLDOWN_MS = 300_000
export const BALANCE_CACHE_TTL_MS = 60_000

interface CooldownEntry {
  cooldownUntil: number
  lastDurationMs: number
}

// In-memory only: clears automatically on page reload
const endpointCooldownMap = new Map<string, CooldownEntry>()

export const clearAllRpcCooldowns = (): void => {
  endpointCooldownMap.clear()
}

export const getActiveCooldownCount = (): number => {
  const now = Date.now()
  let count = 0
  for (const entry of endpointCooldownMap.values()) {
    if (entry.cooldownUntil > now) count += 1
  }
  return count
}

export const recordEndpoint429 = (url: string): number => {
  const key = url.trim().toLowerCase()
  const existing = endpointCooldownMap.get(key)
  const nextDuration = existing
    ? Math.min(MAX_429_COOLDOWN_MS, existing.lastDurationMs * 2)
    : INITIAL_429_COOLDOWN_MS
  endpointCooldownMap.set(key, {
    cooldownUntil: Date.now() + nextDuration,
    lastDurationMs: nextDuration,
  })
  return nextDuration
}

export const recordEndpointSuccess = (url: string): void => {
  const key = url.trim().toLowerCase()
  endpointCooldownMap.delete(key)
}

export const isEndpointCoolingDown = (url: string): boolean => {
  const key = url.trim().toLowerCase()
  const entry = endpointCooldownMap.get(key)
  if (!entry) return false
  return Date.now() < entry.cooldownUntil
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
    const key = url.trim().toLowerCase()
    const entry = endpointCooldownMap.get(key)
    if (entry && entry.cooldownUntil > now) {
      cooled.push({
        url,
        cooldownUntil: entry.cooldownUntil,
        secondsLeft: Math.max(1, Math.ceil((entry.cooldownUntil - now) / 1000)),
      })
    } else {
      available.push(url)
    }
  }

  if (available.length > 0 || cooled.length === 0) {
    return {
      allCoolingDown: false,
      availableEndpoints: available,
      cooledEndpoints: cooled,
      earliestRetryMs: 0,
      secondsLeft: 0,
      retryTimeFormatted: null,
    }
  }

  const earliestRetryMs = Math.min(...cooled.map((c) => c.cooldownUntil))
  const secondsLeft = Math.max(1, Math.ceil((earliestRetryMs - now) / 1000))
  let retryTimeFormatted: string | null = null
  try {
    retryTimeFormatted = new Date(earliestRetryMs).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  } catch {
    retryTimeFormatted = `${secondsLeft}s`
  }

  return {
    allCoolingDown: true,
    availableEndpoints: [],
    cooledEndpoints: cooled,
    earliestRetryMs,
    secondsLeft,
    retryTimeFormatted,
  }
}

export interface CachedWalletBalance {
  eth: string | null
  usdt: string | null
  usdc: string | null
  updatedAt: string
  fetchedAtMs: number
  endpointUsed: string | null
  blockNumber: number | null
  latencyMs: number | null
}

const balanceCache = new Map<string, CachedWalletBalance>()

export const getCachedWalletBalance = (
  chain: string,
  address: string
): { entry: CachedWalletBalance; isFresh: boolean } | null => {
  const key = `${chain.toLowerCase()}:${address.trim().toLowerCase()}`
  const entry = balanceCache.get(key)
  if (!entry) return null
  const isFresh = Date.now() - entry.fetchedAtMs < BALANCE_CACHE_TTL_MS
  return { entry, isFresh }
}

export const setCachedWalletBalance = (
  chain: string,
  address: string,
  entry: CachedWalletBalance
): void => {
  const key = `${chain.toLowerCase()}:${address.trim().toLowerCase()}`
  balanceCache.set(key, entry)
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
  if (drainTimer) {
    clearTimeout(drainTimer)
    drainTimer = null
  }
  if (activeCount >= MAX_CONCURRENT_REQUESTS || pendingQueue.length === 0) {
    return
  }

  const now = Date.now()
  const elapsed = now - lastStartTimestamp
  if (elapsed < REQUEST_SPACING_MS) {
    drainTimer = setTimeout(drainQueue, REQUEST_SPACING_MS - elapsed)
    return
  }

  const nextTask = pendingQueue.shift()
  if (!nextTask) return

  activeCount += 1
  lastStartTimestamp = Date.now()

  void nextTask
    .run()
    .then((res) => nextTask.resolve(res))
    .catch((err) => nextTask.reject(err))
    .finally(() => {
      activeCount -= 1
      drainQueue()
    })

  if (activeCount < MAX_CONCURRENT_REQUESTS && pendingQueue.length > 0) {
    drainTimer = setTimeout(drainQueue, REQUEST_SPACING_MS)
  }
}

export const enqueueBalanceRequest = <T>(run: () => Promise<T>): Promise<T> => {
  return new Promise<T>((resolve, reject) => {
    pendingQueue.push({
      run: run as () => Promise<unknown>,
      resolve: resolve as (val: unknown) => void,
      reject,
    })
    drainQueue()
  })
}
