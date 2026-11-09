// lib/storage-backend/routing.ts — Fixed source routing (vanity/wordlist -> Sheet; import/recover/manual/derive/safe-wallet -> MongoDB) with global toggle
import type { StorageBackendId, StorageSaveSource } from './types'

export const SAVE_RESULTS_TO_SHEET_KEY = 'ledgerly.save_results_to_sheet'
export const STORAGE_ROUTING_CHANGE_EVENT = 'ledgerly-storage-routing-change'

/**
 * Global toggle: "Save Vanity/Wordlist results to Sheet" (default ON = true)
 * When OFF: vanity and wordlist fall back to MongoDB.
 */
export const readSaveResultsToSheet = (): boolean => {
  if (typeof window === 'undefined') return true
  try {
    const raw = window.localStorage.getItem(SAVE_RESULTS_TO_SHEET_KEY)
    if (raw === null) return true
    return raw === 'true'
  } catch {
    return true
  }
}

export const writeSaveResultsToSheet = (enabled: boolean): boolean => {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SAVE_RESULTS_TO_SHEET_KEY, enabled ? 'true' : 'false')
      window.dispatchEvent(new Event(STORAGE_ROUTING_CHANGE_EVENT))
    } catch {}
  }
  return enabled
}

export const subscribeSaveResultsToSheet = (onChange: () => void): (() => void) => {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener(STORAGE_ROUTING_CHANGE_EVENT, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(STORAGE_ROUTING_CHANGE_EVENT, onChange)
    window.removeEventListener('storage', onChange)
  }
}

/**
 * Fixed routing rules:
 * - 'vanity' | 'wordlist' -> 'sheet' when global toggle is ON, otherwise 'mongodb'
 * - 'import' | 'recover' | 'manual' | 'derive' | 'safe-wallet' | 'wallets' -> strictly 'mongodb'
 */
export const resolveStorageBackendForSource = (
  source?: StorageSaveSource,
): StorageBackendId => {
  if (source === 'vanity' || source === 'wordlist') {
    return readSaveResultsToSheet() ? 'sheet' : 'mongodb'
  }
  return 'mongodb'
}
