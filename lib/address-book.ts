// lib/address-book.ts — Address Book collection sync and EIP-8117 leading-zero + 4-6 suffix lookalike poison detector
import { countLeadingZeroNibbles } from '@/lib/eip8117'
import { ensureActiveSession } from '@/lib/secret-client'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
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

export const LOOKALIKE_WARNING_LABEL =
  'Possible lookalike/poisoned address — verify the full address before using'

export interface LookalikeWarning {
  isLookalike: boolean
  matchedAddress: string
  matchedLabel: string
  prefix4: string
  suffix4: string
  matchedSuffix: string
  leadingZeroCount: number
  reason: 'leading_zeros_and_suffix' | 'prefix4_and_suffix4'
  warningLabel: string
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

const computeSharedTrailingHex = (a: string, b: string, maxCheck = 6): string => {
  const limit = Math.min(a.length, b.length, maxCheck)
  let matched = ''
  for (let i = 1; i <= limit; i += 1) {
    if (a[a.length - i] === b[b.length - i]) {
      matched = a[a.length - i]! + matched
    } else {
      break
    }
  }
  return matched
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
  const candLeadZeros = countLeadingZeroNibbles(candidateTrim)

  for (const item of knownEntries) {
    const knownTrim = item.address.trim()
    if (!knownTrim || knownTrim.toLowerCase() === candLower) continue
    const knownHex = extractHexCore(knownTrim)
    if (knownHex.length < 10 || knownHex === candHex) continue

    const sharedSuffix = computeSharedTrailingHex(candHex, knownHex, 6)
    if (sharedSuffix.length < 4) continue

    const knownLeadZeros = countLeadingZeroNibbles(knownTrim)
    const sameLeadingZeroRun = candLeadZeros > 0 && candLeadZeros === knownLeadZeros
    const samePrefix4 = knownHex.slice(0, 4) === candPrefix4

    if (sameLeadingZeroRun || samePrefix4) {
      return {
        isLookalike: true,
        matchedAddress: knownTrim,
        matchedLabel: item.label || `${knownTrim.slice(0, 6)}…${knownTrim.slice(-4)}`,
        prefix4: candPrefix4,
        suffix4: candSuffix4,
        matchedSuffix: sharedSuffix,
        leadingZeroCount: candLeadZeros,
        reason: sameLeadingZeroRun ? 'leading_zeros_and_suffix' : 'prefix4_and_suffix4',
        warningLabel: LOOKALIKE_WARNING_LABEL,
      }
    }
  }
  return null
}

const isAddressBookSource = (v: unknown): v is AddressBookSource =>
  v === 'wallets' || v === 'activity' || v === 'manual'

const parseAddressBookEntry = (item: unknown): AddressBookEntry | null => {
  if (typeof item !== 'object' || item === null) return null
  const id = 'id' in item && typeof item.id === 'string' ? item.id : ''
  const address = 'address' in item && typeof item.address === 'string' ? item.address : ''
  const label = 'label' in item && typeof item.label === 'string' ? item.label : ''
  const group = 'group' in item && typeof item.group === 'string' ? item.group : 'General'
  const note = 'note' in item && typeof item.note === 'string' ? item.note : ''
  const source = 'source' in item && isAddressBookSource(item.source) ? item.source : 'manual'
  const updatedAt = 'updatedAt' in item && typeof item.updatedAt === 'string' ? item.updatedAt : ''
  if (!id || !address) return null
  return { id, address, label, group, note, source, updatedAt }
}

export const loadLocalAddressBook = (): AddressBookEntry[] => {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(ADDRESS_BOOK_STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const entries: AddressBookEntry[] = []
    for (const item of parsed) {
      const valid = parseAddressBookEntry(item)
      if (valid) entries.push(valid)
    }
    return entries
  } catch {
    return []
  }
}

export const readAddressBookEntries = (): AddressBookEntry[] => loadLocalAddressBook()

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
    const data: unknown = await res.json()
    if (typeof data === 'object' && data !== null && 'items' in data && Array.isArray(data.items)) {
      const validItems: AddressBookEntry[] = []
      for (const item of data.items) {
        const valid = parseAddressBookEntry(item)
        if (valid) validItems.push(valid)
      }
      return saveLocalAddressBook(validItems)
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
    updatedAt: formatVietnamIsoTimestamp(),
  }
  const next = [entry, ...loadLocalAddressBook().filter((e) => e.address.toLowerCase() !== entry.address.toLowerCase())]
  saveLocalAddressBook(next)
  return syncAddressBookWithMongo([entry])
}

export const syncWalletsToAddressBookClient = async (
  items: Array<{ address: string; label: string; group: string; note: string }>
): Promise<AddressBookEntry[]> => {
  const nowIso = formatVietnamIsoTimestamp()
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
