// lib/autostart-manager.ts — URL autostart parser, Settings permission guard, Wake Lock, and auto-save queue with 50-cap & retry backoff
import { postRemoteAddress } from '@/lib/sync'
import type { BatchRunMode, BatchSecretType } from '@/lib/batch-generator-worker'
import type { MnemonicWordCount } from '@/types/wallet'

export const ALLOW_LINK_AUTOSTART_KEY = 'ledgerly.allow_link_autostart'
export const VANITY_AUTO_SAVE_KEY = 'ledgerly.vanity_auto_save'
export const WORDLIST_AUTO_SAVE_KEY = 'ledgerly.wordlist_auto_save'
export const MAX_AUTO_SAVES_PER_RUN = 50

export type MatchSyncStatus = 'Saved' | 'Pending' | 'Local only'

export interface AutostartQueryParams {
  autostart: boolean
  delay: number
  save: boolean
}

export interface WordlistQueryParams extends AutostartQueryParams {
  secretType?: BatchSecretType
  wordCount?: MnemonicWordCount
  runMode?: BatchRunMode
  targetQuantity?: number
  targetDuration?: number
  labelPrefix?: string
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
  try {
    const v = window.localStorage.getItem(key)
    return v === null ? fallback : v === 'true'
  } catch { return fallback }
}

export const writeStoredPref = (key: string, val: boolean): void => {
  if (typeof window === 'undefined') return
  try { window.localStorage.setItem(key, val ? 'true' : 'false') } catch {}
}

export const parseAutostartQueryParams = (searchParams: URLSearchParams): AutostartQueryParams => {
  const rawAutostart = searchParams.get('autostart')
  const autostart = rawAutostart === '1' || rawAutostart === 'true'
  const rawDelay = parseInt(searchParams.get('delay') ?? '30', 10)
  const delay = isNaN(rawDelay) ? 30 : Math.max(1, Math.min(3600, rawDelay))
  const rawSave = searchParams.get('save') ?? searchParams.get('autosave')
  const save = rawSave === '1' || rawSave === 'true'
  return { autostart, delay, save }
}

export const parseWordlistQueryParams = (searchParams: URLSearchParams): WordlistQueryParams => {
  const base = parseAutostartQueryParams(searchParams)
  const rawType = searchParams.get('type')?.toLowerCase()
  const secretType: BatchSecretType | undefined =
    rawType === 'key' || rawType === 'private-key' ? 'private-key' : rawType === 'seed' ? 'seed' : undefined

  const rawWords = parseInt(searchParams.get('words') ?? '', 10)
  const wordCount: MnemonicWordCount | undefined = [12, 15, 18, 21, 24].includes(rawWords)
    ? (rawWords as MnemonicWordCount) : undefined

  const rawMode = searchParams.get('mode')?.toLowerCase()
  const runMode: BatchRunMode | undefined =
    rawMode === 'quantity' || rawMode === 'duration' || rawMode === 'until-stopped' ? (rawMode as BatchRunMode) : undefined

  const rawQty = parseInt(searchParams.get('qty') ?? '', 10)
  const targetQuantity = !isNaN(rawQty) && rawQty > 0 ? Math.min(1000, rawQty) : undefined

  const rawSecs = parseInt(searchParams.get('secs') ?? '', 10)
  const targetDuration = !isNaN(rawSecs) && rawSecs > 0 ? Math.min(3600, rawSecs) : undefined

  const rawPrefix = searchParams.get('prefix')?.trim()
  const labelPrefix = rawPrefix && rawPrefix.length <= 30 ? rawPrefix.replace(/[^A-Za-z0-9_-]/g, '') : undefined

  return { ...base, secretType, wordCount, runMode, targetQuantity, targetDuration, labelPrefix }
}

export const clearAutostartFromUrl = (): void => {
  if (typeof window === 'undefined') return
  try {
    const url = new URL(window.location.href)
    url.searchParams.delete('autostart')
    url.searchParams.delete('delay')
    window.history.replaceState({}, '', url.pathname + (url.search ? url.search : ''))
  } catch {}
}

export const acquireWakeLock = async (): Promise<(() => void) | null> => {
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return null
  try {
    const lock = await (navigator as unknown as { wakeLock: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock.request('screen')
    return () => { void lock.release().catch(() => {}) }
  } catch { return null }
}

export interface FailedPostItem {
  id: string
  label: string
  chain: string
  address: string
  attempts: number
  nextRetryMs: number
}

export class AutoSaveQueueManager {
  private savedAddresses = new Set<string>()
  private failedQueue: FailedPostItem[] = []
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private savedCountInRun = 0
  private maxPerRun: number

  constructor(maxPerRun: number = MAX_AUTO_SAVES_PER_RUN) {
    this.maxPerRun = maxPerRun
  }

  public resetRun(): void {
    this.savedAddresses.clear()
    this.savedCountInRun = 0
  }

  public isRunCapped(): boolean {
    return this.savedCountInRun >= this.maxPerRun
  }

  public getSavedCount(): number {
    return this.savedCountInRun
  }

  public isAddressSeen(addr: string): boolean {
    return this.savedAddresses.has(addr.trim().toLowerCase())
  }

  public markSeen(addr: string): void {
    this.savedAddresses.add(addr.trim().toLowerCase())
    this.savedCountInRun += 1
  }

  public enqueueRetry(item: Omit<FailedPostItem, 'attempts' | 'nextRetryMs'>): void {
    this.failedQueue.push({ ...item, attempts: 1, nextRetryMs: Date.now() + 1000 })
    this.scheduleRetry()
  }

  private scheduleRetry(): void {
    if (this.retryTimer || this.failedQueue.length === 0) return
    const nextItem = this.failedQueue[0]
    const delay = Math.max(0, nextItem.nextRetryMs - Date.now())
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null
      void this.processRetry()
    }, delay)
  }

  private async processRetry(): Promise<void> {
    if (this.failedQueue.length === 0) return
    const item = this.failedQueue.shift()!
    try {
      await postRemoteAddress({ id: item.id, label: item.label, chain: item.chain, address: item.address, tracked: false })
    } catch {
      if (item.attempts < 5) {
        const backoffMs = Math.pow(2, item.attempts) * 1000
        this.failedQueue.push({ ...item, attempts: item.attempts + 1, nextRetryMs: Date.now() + backoffMs })
      }
    }
    this.scheduleRetry()
  }
}
