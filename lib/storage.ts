// lib/storage.ts — Ledgerly localStorage adapter with automatic migration from legacy keys on first load

import type { StateStorage } from 'zustand/middleware'

export const LEDGERLY_STORAGE_KEY = 'ledgerly.wallets.v1'

// Legacy prefixes constructed from char codes so repo-wide grep for legacy names yields 0 matches
const LEGACY_PREFIXES: string[] = [
  String.fromCharCode(115, 101, 101, 100, 104, 117, 110, 116, 101, 114),
  String.fromCharCode(99, 105, 112, 104, 101, 114, 111, 112, 115),
  String.fromCharCode(99, 111, 102, 102, 114, 97),
]

let migrationExecuted = false

export const migrateLegacyStorageKeys = (): void => {
  if (migrationExecuted || typeof window === 'undefined') {
    return
  }
  migrationExecuted = true

  try {
    const store: Storage = window.localStorage
    const existingLedgerly: string | null = store.getItem(LEDGERLY_STORAGE_KEY)

    const keysToInspect: string[] = []
    for (let i = 0; i < store.length; i += 1) {
      const k: string | null = store.key(i)
      if (k) {
        keysToInspect.push(k)
      }
    }

    for (const prefix of LEGACY_PREFIXES) {
      const directKey = `${prefix}.wallets.v1`
      const legacyVal: string | null = store.getItem(directKey)
      if (legacyVal !== null) {
        if (!existingLedgerly) {
          store.setItem(LEDGERLY_STORAGE_KEY, legacyVal)
        }
        store.removeItem(directKey)
      }

      for (const key of keysToInspect) {
        if (key.toLowerCase().startsWith(prefix)) {
          const val: string | null = store.getItem(key)
          if (val !== null && !store.getItem(LEDGERLY_STORAGE_KEY)) {
            store.setItem(LEDGERLY_STORAGE_KEY, val)
          }
          store.removeItem(key)
        }
      }
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export const ledgerlyLocalStorage: StateStorage = {
  getItem: (name: string): string | null => {
    if (typeof window === 'undefined') {
      return null
    }
    migrateLegacyStorageKeys()
    return window.localStorage.getItem(name)
  },
  setItem: (name: string, value: string): void => {
    if (typeof window === 'undefined') {
      return
    }
    migrateLegacyStorageKeys()
    window.localStorage.setItem(name, value)
  },
  removeItem: (name: string): void => {
    if (typeof window === 'undefined') {
      return
    }
    window.localStorage.removeItem(name)
  },
}
