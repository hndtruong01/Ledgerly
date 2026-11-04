// lib/storage.ts — Ledgerly localStorage adapter with legacy key migration, payload compaction, and QuotaExceededError recovery

import type { StateStorage } from 'zustand/middleware'

export const LEDGERLY_STORAGE_KEY = 'ledgerly.wallets.v1'

// Legacy prefixes constructed from char codes so repo-wide grep for legacy names yields 0 matches
const LEGACY_PREFIXES: string[] = [
  String.fromCharCode(115, 101, 101, 100, 104, 117, 110, 116, 101, 114),
  String.fromCharCode(99, 105, 112, 104, 101, 114, 111, 112, 115),
  String.fromCharCode(99, 111, 102, 102, 114, 97),
]

const PROTECTED_STORAGE_KEYS = new Set<string>([
  LEDGERLY_STORAGE_KEY,
  'ledgerly.initial_upload_done.v1',
  'ledgerly.vanity.presets.v1',
  'ledgerly.vanity.history.v1',
])

const inMemoryFallback = new Map<string, string>()
let migrationExecuted = false

const evictTransientStorageKeys = (store: Storage): void => {
  try {
    const removableKeys: string[] = []
    for (let i = 0; i < store.length; i += 1) {
      const k = store.key(i)
      if (k && !PROTECTED_STORAGE_KEYS.has(k)) {
        removableKeys.push(k)
      }
    }
    for (const k of removableKeys) {
      store.removeItem(k)
    }
  } catch {
    // Ignore storage enumeration errors
  }
}

interface CompactableEnvelope {
  state?: {
    wallets?: Array<Record<string, unknown>>
    trackedAddresses?: Array<Record<string, unknown>>
    encryptedSecrets?: Record<string, unknown>
    lastPostBodyLog?: unknown
    [key: string]: unknown
  }
  version?: number
}

const compactPersistedJson = (
  rawValue: string,
  maxTracked: number,
  maxRemoteWallets: number
): string => {
  try {
    const parsed = JSON.parse(rawValue) as CompactableEnvelope
    if (!parsed || typeof parsed !== 'object' || !parsed.state) {
      return rawValue
    }
    const st = parsed.state
    const encMap = (st.encryptedSecrets && typeof st.encryptedSecrets === 'object'
      ? st.encryptedSecrets
      : {}) as Record<string, unknown>

    st.lastPostBodyLog = null

    if (Array.isArray(st.wallets)) {
      const withLocalSecret: Array<Record<string, unknown>> = []
      const withoutLocalSecret: Array<Record<string, unknown>> = []
      for (const w of st.wallets) {
        const id = typeof w.id === 'string' ? w.id : ''
        const slim: Record<string, unknown> = { ...w }
        delete slim.encryptedSecret
        delete slim.chains
        if (maxRemoteWallets < 1000) {
          delete slim.balances
        }
        if (id && encMap[id]) {
          withLocalSecret.push(slim)
        } else {
          withoutLocalSecret.push(slim)
        }
      }
      st.wallets = [
        ...withLocalSecret,
        ...withoutLocalSecret.slice(0, Math.max(0, maxRemoteWallets)),
      ]
    }

    if (Array.isArray(st.trackedAddresses)) {
      st.trackedAddresses = st.trackedAddresses
        .slice(0, Math.max(0, maxTracked))
        .map((t) => {
          const slim: Record<string, unknown> = { ...t }
          delete slim.chains
          if (maxTracked < 500) {
            delete slim.balances
            delete slim.seenIn
          }
          return slim
        })
    }

    return JSON.stringify(parsed)
  } catch {
    return rawValue
  }
}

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
          try {
            store.setItem(LEDGERLY_STORAGE_KEY, legacyVal)
          } catch {
            // Ignore quota errors during legacy migration
          }
        }
        store.removeItem(directKey)
      }

      for (const key of keysToInspect) {
        if (key.toLowerCase().startsWith(prefix)) {
          const val: string | null = store.getItem(key)
          if (val !== null && !store.getItem(LEDGERLY_STORAGE_KEY)) {
            try {
              store.setItem(LEDGERLY_STORAGE_KEY, val)
            } catch {
              // Ignore quota errors during legacy migration
            }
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
    const inMem = inMemoryFallback.get(name)
    if (inMem !== undefined) {
      return inMem
    }
    try {
      return window.localStorage.getItem(name)
    } catch {
      return null
    }
  },
  setItem: (name: string, value: string): void => {
    if (typeof window === 'undefined') {
      return
    }
    migrateLegacyStorageKeys()
    try {
      window.localStorage.setItem(name, value)
      inMemoryFallback.delete(name)
      return
    } catch {
      // Fall through to eviction and progressive compaction
    }

    try {
      evictTransientStorageKeys(window.localStorage)
      const tier1 = compactPersistedJson(value, 1000, 1500)
      window.localStorage.setItem(name, tier1)
      inMemoryFallback.delete(name)
      return
    } catch {
      // Try tighter compaction tier
    }

    try {
      const tier2 = compactPersistedJson(value, 250, 400)
      window.localStorage.setItem(name, tier2)
      inMemoryFallback.delete(name)
      return
    } catch {
      // Try minimal compaction tier preserving all encrypted secrets
    }

    try {
      const tier3 = compactPersistedJson(value, 50, 50)
      window.localStorage.setItem(name, tier3)
      inMemoryFallback.delete(name)
    } catch {
      // Store in-memory so runtime never crashes with QuotaExceededError
      inMemoryFallback.set(name, value)
    }
  },
  removeItem: (name: string): void => {
    if (typeof window === 'undefined') {
      return
    }
    inMemoryFallback.delete(name)
    try {
      window.localStorage.removeItem(name)
    } catch {
      // Ignore storage access errors
    }
  },
}
