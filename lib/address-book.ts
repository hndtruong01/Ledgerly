// lib/address-book.ts — Address Book collection sync (address, label, group, note, source) and 4+4 hex lookalike poison detector
import { ensureActiveSession } from '@/lib/secret-client'
import type { TrackedAddress, Wallet } from '@/types/wallet'

export type AddressBookSource = 'wallets' | 'activity' | 'manual'

export interface AddressBookEntry {
  id: string
  address: string
  label: string
  group: string
  note: string
  source: AddressBookSource
  updatedAt: string
}

export interface LookalikeWarning {
  isLookalike: boolean
  matchedAddress: string
  matchedLabel: string
  prefix4: string
  suffix4: string
}

const ADDRESS_BOOK_STORAGE_KEY = 'ledgerly.address_book.v1'
const addressBookListeners = new Set<(entries: AddressBookEntry[]) => void>()

const notifyAddressBookListeners = (entries: AddressBookEntry[]): void => {
  for (const fn of addressBookListeners) fn(entries)
}

export const extractHexCore = (address: string): string => {
  const trimmed = address.trim().toLowerCase()
  const clean = trimmed.startsWith('0x') ? trimmed.slice(2) : trimmed
  return clean.replace(/[^0-9a-f]/g, '')
}

export const findLookalikeMatch = (
  candidateAddress: string,
  knownEntries: ReadonlyArray<{ address: string; label: string }>
): LookalikeWarning | null => {
  const candidateTrim = candidateAddress.trim()
  if (candidateTrim.length < 12) return null
  const candLower = candidateTrim.toLowerCase()
  const candHex = extractHexCore(candidateTrim)
  if (candHex.length < 10) return null

  const candPrefix4 = candHex.slice(0, 4)
  const candSuffix4 = candHex.slice(-4)

  for (const item of knownEntries) {
    const knownTrim = item.address.trim()
    if (!knownTrim || knownTrim.toLowerCase() === candLower) continue
    const knownHex = extractHexCore(knownTrim)
    if (knownHex.length < 10) continue
    if (knownHex.slice(0, 4) === candPrefix4 && knownHex.slice(-4) === candSuffix4) {
      return {
        isLookalike: true,
        matchedAddress: knownTrim,
        matchedLabel: item.label || `${knownTrim.slice(0, 6)}…${knownTrim.slice(-4)}`,
        prefix4: candPrefix4,
        suffix4: candSuffix4,
      }
    }
  }
  return null
}

export const loadLocalAddressBook = (): AddressBookEntry[] => {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(ADDRESS_BOOK_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as AddressBookEntry[]) : []
  } catch {
    return []
  }
}

export const getCachedAddressBook = (): AddressBookEntry[] => loadLocalAddressBook()

export const subscribeAddressBook = (fn: (entries: AddressBookEntry[]) => void): (() => void) => {
  addressBookListeners.add(fn)
  return () => {
    addressBookListeners.delete(fn)
  }
}

export const saveLocalAddressBook = (entries: AddressBookEntry[]): AddressBookEntry[] => {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(ADDRESS_BOOK_STORAGE_KEY, JSON.stringify(entries))
    } catch {}
  }
  notifyAddressBookListeners(entries)
  return entries
}

export const buildCombinedAddressBook = (params: {
  wallets: readonly Wallet[]
  trackedAddresses: readonly TrackedAddress[]
  savedEntries?: readonly AddressBookEntry[]
}): AddressBookEntry[] => {
  const byLower = new Map<string, AddressBookEntry>()
  for (const e of params.savedEntries ?? loadLocalAddressBook()) {
    byLower.set(e.address.trim().toLowerCase(), e)
  }
  for (const w of params.wallets) {
    const key = w.address.trim().toLowerCase()
    const existing = byLower.get(key)
    byLower.set(key, {
      id: existing?.id ?? `ab-w-${w.id}`,
      address: w.address.trim(),
      label: existing?.label || w.label,
      group: existing?.group || w.batchTag || 'Wallets',
      note: existing?.note || w.notes || '',
      source: existing?.source ?? 'wallets',
      updatedAt: existing?.updatedAt ?? w.createdAt,
    })
  }
  for (const t of params.trackedAddresses) {
    const key = t.address.trim().toLowerCase()
    if (!byLower.has(key)) {
      byLower.set(key, {
        id: `ab-t-${t.id}`,
        address: t.address.trim(),
        label: t.label,
        group: t.seenIn?.length ? 'Activity' : 'Watchlist',
        note: t.note ?? '',
        source: t.seenIn?.length ? 'activity' : 'wallets',
        updatedAt: t.createdAt,
      })
    }
  }
  return Array.from(byLower.values())
}

export const syncAddressBookWithMongo = async (seedEntries: AddressBookEntry[]): Promise<AddressBookEntry[]> => {
  try {
    await ensureActiveSession()
    if (seedEntries.length > 0) {
      await fetch('/api/address-book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ items: seedEntries.slice(0, 200) }),
      })
    }
    const res = await fetch('/api/address-book', { credentials: 'same-origin' })
    if (!res.ok) return loadLocalAddressBook()
    const data = (await res.json()) as { items?: AddressBookEntry[] }
    if (Array.isArray(data.items)) {
      return saveLocalAddressBook(data.items)
    }
  } catch {}
  return loadLocalAddressBook()
}

export const fetchAddressBookClient = async (): Promise<AddressBookEntry[]> => syncAddressBookWithMongo([])

export const upsertAddressBookEntryClient = async (input: {
  address: string
  label: string
  group: string
  note: string
  source: AddressBookSource
}): Promise<AddressBookEntry[]> => {
  const entry: AddressBookEntry = {
    id: `ab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    address: input.address.trim(),
    label: input.label.trim(),
    group: input.group.trim() || 'General',
    note: input.note.trim(),
    source: input.source,
    updatedAt: new Date().toISOString(),
  }
  const next = [entry, ...loadLocalAddressBook().filter((e) => e.address.toLowerCase() !== entry.address.toLowerCase())]
  saveLocalAddressBook(next)
  return syncAddressBookWithMongo([entry])
}

export const syncWalletsToAddressBookClient = async (
  items: Array<{ address: string; label: string; group: string; note: string }>
): Promise<AddressBookEntry[]> => {
  const nowIso = new Date().toISOString()
  const entries: AddressBookEntry[] = items.map((item, idx) => ({
    id: `ab-sync-${idx}-${item.address.slice(0, 8)}`,
    address: item.address.trim(),
    label: item.label.trim(),
    group: item.group.trim() || 'Wallets',
    note: item.note.trim(),
    source: 'wallets',
    updatedAt: nowIso,
  }))
  const byLower = new Map<string, AddressBookEntry>()
  for (const e of [...loadLocalAddressBook(), ...entries]) byLower.set(e.address.toLowerCase(), e)
  saveLocalAddressBook(Array.from(byLower.values()))
  return syncAddressBookWithMongo(entries)
}

export const deleteAddressBookEntryClient = async (id: string): Promise<AddressBookEntry[]> => {
  const next = loadLocalAddressBook().filter((e) => e.id !== id)
  saveLocalAddressBook(next)
  try {
    await ensureActiveSession()
    await fetch(`/api/address-book?id=${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'same-origin' })
  } catch {}
  return next
}
