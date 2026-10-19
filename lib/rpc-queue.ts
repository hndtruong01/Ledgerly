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

const endpointCooldownMap = new Map<string, CooldownEntry>()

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
  if (Date.now() >= entry.cooldownUntil) {
    return false
  }
  return true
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
