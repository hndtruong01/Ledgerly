// lib/autostart-manager.ts — URL autostart parser, Settings permission guard, rolling buffer cap + 300MB RAM guard, Wordlist config, Wake Lock, and auto-save queue
import { postRemoteAddress } from '@/lib/sync'
import type { BatchRunMode, BatchSecretType, BatchThrottle } from '@/lib/batch-generator-worker'
import { DEFAULT_SOURCE_PREFIXES, readSourcePrefix, writeSourcePrefix } from '@/lib/wallet-naming'
import type { MnemonicWordCount } from '@/types/wallet'

export const ALLOW_LINK_AUTOSTART_KEY = 'ledgerly.allow_link_autostart'
export const VANITY_AUTO_SAVE_KEY = 'ledgerly.vanity_auto_save'
export const WORDLIST_AUTO_SAVE_KEY = 'ledgerly.wordlist_auto_save'
export const WORDLIST_CONFIG_STORAGE_KEY = 'ledgerly.wordlist.config.v1'
export const EXPLORER_SETTINGS_STORAGE_KEY = 'vault_explorer_settings'
export const ROLLING_BUFFER_CAP_KEY = 'ledgerly.rolling_buffer_cap.v1'
export const ROLLING_BUFFER_WARN_SEEN_KEY = 'ledgerly.rolling_buffer_warn_seen.v1'
export const DEFAULT_ROLLING_BUFFER_CAP = 10_000
export const MIN_ROLLING_BUFFER_CAP = 100
export const MAX_ROLLING_BUFFER_CAP = 20_000
export const ROLLING_BUFFER_WARN_THRESHOLD = 3_000
export const BASE_MEMORY_GUARD_MB = 300
export const MAX_AUTO_SAVES_PER_RUN = 50

export type MatchSyncStatus = 'Saved' | 'Pending' | 'Local only'

export interface WordlistPersistedConfig {
  secretType: BatchSecretType; words: MnemonicWordCount; runMode: BatchRunMode
  quantity: number; seconds: number; labelPrefix: string; autoSave: boolean; throttle: BatchThrottle
}

export const DEFAULT_WORDLIST_PERSISTED_CONFIG: WordlistPersistedConfig = {
  secretType: 'seed', words: 12, runMode: 'quantity', quantity: 50, seconds: 10, labelPrefix: DEFAULT_SOURCE_PREFIXES.wordlist, autoSave: false, throttle: 'Medium',
}

export interface AutostartQueryParams { autostart: boolean; delay: number; save: boolean }

export interface WordlistQueryParams extends AutostartQueryParams {
  secretType?: BatchSecretType; wordCount?: MnemonicWordCount; runMode?: BatchRunMode
  targetQuantity?: number; targetDuration?: number; labelPrefix?: string
}

export const clampRollingBufferCap = (val: number): number =>
  Math.max(MIN_ROLLING_BUFFER_CAP, Math.min(MAX_ROLLING_BUFFER_CAP, Math.round(val) || DEFAULT_ROLLING_BUFFER_CAP))

export const readRollingBufferCap = (): number => {
  if (typeof window === 'undefined') return DEFAULT_ROLLING_BUFFER_CAP
  try {
    const raw = window.localStorage.getItem(ROLLING_BUFFER_CAP_KEY)
    if (!raw) return DEFAULT_ROLLING_BUFFER_CAP
    return clampRollingBufferCap(Number(raw))
  } catch { return DEFAULT_ROLLING_BUFFER_CAP }
}

export const writeRollingBufferCap = (cap: number): number => {
  const clamped = clampRollingBufferCap(cap)
  if (typeof window !== 'undefined') {
    try { window.localStorage.setItem(ROLLING_BUFFER_CAP_KEY, String(clamped)) } catch {}
  }
  return clamped
}

/**
 * Keeps the 300MB memory guard and lowers its threshold proportionally as the rolling buffer cap increases
 * (300MB at <=1,000 rows, scaling proportionally down to 180MB at 20,000 rows to leave headroom for spikes).
 */
export const computeMemoryGuardThresholdMb = (cap: number): number => {
  const safeCap = clampRollingBufferCap(cap)
  if (safeCap <= 1_000) return BASE_MEMORY_GUARD_MB
  const ratio = (safeCap - 1_000) / (MAX_ROLLING_BUFFER_CAP - 1_000)
  return Math.round(BASE_MEMORY_GUARD_MB * (1 - ratio * 0.4))
}

export const readCurrentHeapUsageMb = (): number | null => {
  if (typeof performance === 'undefined') return null
  const mem = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory
  if (!mem || typeof mem.usedJSHeapSize !== 'number') return null
  return Math.round((mem.usedJSHeapSize / (1024 * 1024)) * 10) / 10
}

export const readAllowLinkAutostart = (): boolean => {
  if (typeof window === 'undefined') return false
  try { return window.localStorage.getItem(ALLOW_LINK_AUTOSTART_KEY) === 'true' } catch { return false }
}

export const writeAllowLinkAutostart = (enabled: boolean): void => {
  if (typeof window === 'undefined') return
  try { window.localStorage.setItem(ALLOW_LINK_AUTOSTART_KEY, enabled ? 'true' : 'false') } catch {}
}

export const readStoredPref = (key: string, fallback: boolean = false): boolean => {
  if (typeof window === 'undefined') return fallback
  try { const v = window.localStorage.getItem(key); return v === null ? fallback : v === 'true' } catch { return fallback }
}

export const writeStoredPref = (key: string, val: boolean): void => {
  if (typeof window === 'undefined') return
  try { window.localStorage.setItem(key, val ? 'true' : 'false') } catch {}
}

export const readWordlistRunConfig = (): WordlistPersistedConfig => {
  if (typeof window === 'undefined') return { ...DEFAULT_WORDLIST_PERSISTED_CONFIG }
  try {
    const raw = window.localStorage.getItem(WORDLIST_CONFIG_STORAGE_KEY)
    const fallbackAutoSave = readStoredPref(WORDLIST_AUTO_SAVE_KEY, DEFAULT_WORDLIST_PERSISTED_CONFIG.autoSave)
    const defaultPrefix = readSourcePrefix('wordlist')
    if (!raw) return { ...DEFAULT_WORDLIST_PERSISTED_CONFIG, labelPrefix: defaultPrefix, autoSave: fallbackAutoSave }
    const parsed = JSON.parse(raw) as Partial<WordlistPersistedConfig>
    const secretType: BatchSecretType = parsed.secretType === 'private-key' ? 'private-key' : 'seed'
    const words: MnemonicWordCount = parsed.words === 24 ? 24 : 12
    const runMode: BatchRunMode = parsed.runMode === 'duration' || parsed.runMode === 'until-stopped' ? parsed.runMode : 'quantity'
    const quantity = typeof parsed.quantity === 'number' && Number.isFinite(parsed.quantity) ? Math.max(1, Math.min(1000, Math.round(parsed.quantity))) : DEFAULT_WORDLIST_PERSISTED_CONFIG.quantity
    const seconds = typeof parsed.seconds === 'number' && Number.isFinite(parsed.seconds) ? Math.max(1, Math.min(60, Math.round(parsed.seconds))) : DEFAULT_WORDLIST_PERSISTED_CONFIG.seconds
    const rawLabelPrefix = typeof parsed.labelPrefix === 'string' ? parsed.labelPrefix : defaultPrefix
    const labelPrefix = rawLabelPrefix === 'Batch-Wallet-' ? defaultPrefix : rawLabelPrefix.slice(0, 30)
    const autoSave = typeof parsed.autoSave === 'boolean' ? parsed.autoSave : fallbackAutoSave
    const throttle: BatchThrottle = parsed.throttle === 'Low' || parsed.throttle === 'High' ? parsed.throttle : 'Medium'
    return { secretType, words, runMode, quantity, seconds, labelPrefix, autoSave, throttle }
  } catch { return { ...DEFAULT_WORDLIST_PERSISTED_CONFIG } }
}

export const writeWordlistRunConfig = (patch: Partial<WordlistPersistedConfig>): WordlistPersistedConfig => {
  const next: WordlistPersistedConfig = { ...readWordlistRunConfig(), ...patch }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(WORDLIST_CONFIG_STORAGE_KEY, JSON.stringify(next))
      if (patch.labelPrefix !== undefined) writeSourcePrefix('wordlist', patch.labelPrefix)
      if (patch.autoSave !== undefined) writeStoredPref(WORDLIST_AUTO_SAVE_KEY, next.autoSave)
    } catch {}
  }
  return next
}

export const resolveWordlistInitialConfig = (searchInput: string | URLSearchParams): WordlistPersistedConfig => {
  const next: WordlistPersistedConfig = { ...readWordlistRunConfig() }
  const params = typeof searchInput === 'string' ? new URLSearchParams(searchInput.startsWith('?') ? searchInput.slice(1) : searchInput) : searchInput
  const rawType = params.get('type')?.trim().toLowerCase()
  if (rawType === 'key' || rawType === 'private-key') next.secretType = 'private-key'; else if (rawType === 'seed') next.secretType = 'seed'
  const rawWords = params.get('words')?.trim()
  if (rawWords === '12') next.words = 12; else if (rawWords === '24') next.words = 24
  const rawMode = params.get('mode')?.trim().toLowerCase()
  if (rawMode === 'qty' || rawMode === 'quantity') next.runMode = 'quantity'
  else if (rawMode === 'secs' || rawMode === 'duration') next.runMode = 'duration'
  else if (rawMode === 'until' || rawMode === 'until-stopped') next.runMode = 'until-stopped'
  const rawQty = params.get('qty')
  if (rawQty !== null && Number.isFinite(Number(rawQty))) next.quantity = Math.max(1, Math.min(1000, Math.round(Number(rawQty))))
  const rawSecs = params.get('secs')
  if (rawSecs !== null && Number.isFinite(Number(rawSecs))) next.seconds = Math.max(1, Math.min(60, Math.round(Number(rawSecs))))
  const rawPrefix = params.get('prefix')
  if (rawPrefix !== null) { const clean = rawPrefix.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30); if (clean.length > 0) next.labelPrefix = clean }
  const rawThrottle = params.get('throttle')?.trim().toLowerCase()
  if (rawThrottle === 'low') next.throttle = 'Low'; else if (rawThrottle === 'medium') next.throttle = 'Medium'; else if (rawThrottle === 'high') next.throttle = 'High'
  const rawAutosave = params.get('autosave') ?? params.get('save')
  if (rawAutosave === '0' || rawAutosave === 'false') next.autoSave = false
  return next
}

export const parseAutostartQueryParams = (searchParams: URLSearchParams): AutostartQueryParams => {
  const rawAutostart = searchParams.get('autostart'), autostart = rawAutostart === '1' || rawAutostart === 'true'
  const rawDelay = parseInt(searchParams.get('delay') ?? '30', 10), delay = isNaN(rawDelay) ? 30 : Math.max(1, Math.min(3600, rawDelay))
  const rawSave = searchParams.get('save') ?? searchParams.get('autosave'), save = rawSave === '1' || rawSave === 'true'
  return { autostart, delay, save }
}

export const parseWordlistQueryParams = (searchParams: URLSearchParams): WordlistQueryParams => {
  const base = parseAutostartQueryParams(searchParams), cfg = resolveWordlistInitialConfig(searchParams)
  return { ...base, secretType: cfg.secretType, wordCount: cfg.words, runMode: cfg.runMode, targetQuantity: cfg.quantity, targetDuration: cfg.seconds, labelPrefix: cfg.labelPrefix }
}

export const clearAutostartFromUrl = (): void => {
  if (typeof window === 'undefined') return
  try { const url = new URL(window.location.href); url.searchParams.delete('autostart'); url.searchParams.delete('delay'); window.history.replaceState({}, '', url.pathname + (url.search ? url.search : '')) } catch {}
}

export const acquireWakeLock = async (): Promise<(() => void) | null> => {
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return null
  try {
    const lock = await (navigator as unknown as { wakeLock: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock.request('screen')
    return () => { void lock.release().catch(() => {}) }
  } catch { return null }
}

export interface FailedPostItem { id: string; label: string; chain: string; address: string; attempts: number; nextRetryMs: number }

export class AutoSaveQueueManager {
  private savedAddresses = new Set<string>()
  private failedQueue: FailedPostItem[] = []
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private savedCountInRun = 0
  private maxPerRun: number

  constructor(maxPerRun: number = MAX_AUTO_SAVES_PER_RUN) { this.maxPerRun = maxPerRun }
  public resetRun(): void { this.savedAddresses.clear(); this.savedCountInRun = 0; this.failedQueue = [] }
  public isRunCapped(): boolean { return this.savedCountInRun >= this.maxPerRun }
  public getSavedCount(): number { return this.savedCountInRun }
  public isAddressSeen(addr: string): boolean { return this.savedAddresses.has(addr.trim().toLowerCase()) }
  public markSeen(addr: string): void { this.savedAddresses.add(addr.trim().toLowerCase()); this.savedCountInRun += 1 }
  public enqueueRetry(item: Omit<FailedPostItem, 'attempts' | 'nextRetryMs'>): void {
    if (!readStoredPref(WORDLIST_AUTO_SAVE_KEY, false) && !readStoredPref(VANITY_AUTO_SAVE_KEY, false)) return
    this.failedQueue.push({ ...item, attempts: 1, nextRetryMs: Date.now() + 1000 })
    this.scheduleRetry()
  }
  private scheduleRetry(): void {
    if (this.retryTimer || this.failedQueue.length === 0) return
    const delay = Math.max(0, this.failedQueue[0].nextRetryMs - Date.now())
    this.retryTimer = setTimeout(() => { this.retryTimer = null; void this.processRetry() }, delay)
  }
  private async processRetry(): Promise<void> {
    if (this.failedQueue.length === 0) return
    const autoSaveStillOn = readStoredPref(WORDLIST_AUTO_SAVE_KEY, false) || readStoredPref(VANITY_AUTO_SAVE_KEY, false)
    if (!autoSaveStillOn) { this.failedQueue = []; return }
    const item = this.failedQueue.shift()!
    try { await postRemoteAddress({ id: item.id, label: item.label, chain: item.chain, address: item.address, tracked: false, actionType: 'auto-save-on-match', autoSaveEnabled: true }) }
    catch { if (item.attempts < 5) this.failedQueue.push({ ...item, attempts: item.attempts + 1, nextRetryMs: Date.now() + Math.pow(2, item.attempts) * 1000 }) }
    this.scheduleRetry()
  }
}
