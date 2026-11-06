// lib/named-lists.ts — Named lists registry (Watchlist, Address Book, plus user-created lists with name and color) and unlimited list assignment
import { upsertAddressBookEntryClient } from '@/lib/address-book'
import { patchRemoteAddress, postRemoteAddress } from '@/lib/sync'
import { mergeListIds } from '@/lib/wallet-family-migration'
import type { ChainFamily, NamedListColor, UnifiedWalletRow } from '@/types/wallet'

export const WATCHLIST_LIST_ID = 'watchlist'
export const ADDRESS_BOOK_LIST_ID = 'address-book'

export const NAMED_LIST_COLORS: readonly NamedListColor[] = [
  'emerald',
  'sky',
  'amber',
  'violet',
  'rose',
  'indigo',
]

export interface NamedListDefinition {
  id: string
  name: string
  color: NamedListColor
  builtIn?: boolean
  isBuiltin?: boolean
  createdAt?: string
}

export const BUILTIN_NAMED_LISTS: readonly NamedListDefinition[] = [
  { id: WATCHLIST_LIST_ID, name: 'Watchlist', color: 'emerald', builtIn: true, isBuiltin: true },
  { id: ADDRESS_BOOK_LIST_ID, name: 'Address Book', color: 'sky', builtIn: true, isBuiltin: true },
]

const NAMED_LISTS_STORAGE_KEY = 'ledgerly_named_lists_v1'
const listeners = new Set<() => void>()

export const getNamedListColorClasses = (color: NamedListColor): {
  badgeBg: string
  badgeText: string
  badgeBorder: string
  dot: string
} => {
  switch (color) {
    case 'emerald':
      return { badgeBg: 'bg-emerald-500/15', badgeText: 'text-emerald-300', badgeBorder: 'border-emerald-500/30', dot: 'bg-emerald-400' }
    case 'sky':
      return { badgeBg: 'bg-sky-500/15', badgeText: 'text-sky-300', badgeBorder: 'border-sky-500/30', dot: 'bg-sky-400' }
    case 'amber':
      return { badgeBg: 'bg-amber-500/15', badgeText: 'text-amber-300', badgeBorder: 'border-amber-500/30', dot: 'bg-amber-400' }
    case 'violet':
      return { badgeBg: 'bg-violet-500/15', badgeText: 'text-violet-300', badgeBorder: 'border-violet-500/30', dot: 'bg-violet-400' }
    case 'rose':
      return { badgeBg: 'bg-rose-500/15', badgeText: 'text-rose-300', badgeBorder: 'border-rose-500/30', dot: 'bg-rose-400' }
    case 'indigo':
    case 'cyan':
      return { badgeBg: 'bg-indigo-500/15', badgeText: 'text-indigo-300', badgeBorder: 'border-indigo-500/30', dot: 'bg-indigo-400' }
  }
}

const isNamedListColor = (v: unknown): v is NamedListColor =>
  v === 'emerald' || v === 'sky' || v === 'amber' || v === 'violet' || v === 'rose' || v === 'indigo' || v === 'cyan'

const readCustomLists = (): NamedListDefinition[] => {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(NAMED_LISTS_STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const out: NamedListDefinition[] = []
    for (const item of parsed) {
      if (typeof item !== 'object' || item === null) continue
      const id = 'id' in item && typeof item.id === 'string' ? item.id.trim() : ''
      const name = 'name' in item && typeof item.name === 'string' ? item.name.trim() : ''
      const color = 'color' in item && isNamedListColor(item.color) ? item.color : 'indigo'
      if (!id || !name || id === WATCHLIST_LIST_ID || id === ADDRESS_BOOK_LIST_ID) continue
      out.push({ id, name, color, builtIn: false, isBuiltin: false })
    }
    return out
  } catch {
    return []
  }
}

const writeCustomLists = (lists: readonly NamedListDefinition[]): void => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(NAMED_LISTS_STORAGE_KEY, JSON.stringify(lists))
  } catch {}
  listeners.forEach((fn) => fn())
}

export const getNamedLists = (): NamedListDefinition[] => [
  ...BUILTIN_NAMED_LISTS,
  ...readCustomLists(),
]

export const subscribeNamedLists = (cb: () => void): (() => void) => {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export const createNamedList = (name: string, color: NamedListColor): NamedListDefinition | null => {
  const cleanName = name.trim().slice(0, 40)
  if (!cleanName) return null
  const custom = readCustomLists()
  const existing = getNamedLists().find((l) => l.name.toLowerCase() === cleanName.toLowerCase())
  if (existing) return existing
  const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  const id = `list-${slug || 'custom'}-${Date.now().toString(36)}`
  const created: NamedListDefinition = { id, name: cleanName, color, builtIn: false, isBuiltin: false }
  writeCustomLists([...custom, created])
  return created
}

export const deleteNamedList = (listId: string): void => {
  if (listId === WATCHLIST_LIST_ID || listId === ADDRESS_BOOK_LIST_ID) return
  const custom = readCustomLists().filter((l) => l.id !== listId)
  writeCustomLists(custom)
}

export const rowBelongsToNamedList = (
  row: Pick<UnifiedWalletRow, 'isTracked' | 'listIds' | 'address'>,
  listId: string,
  addressBookSet?: ReadonlySet<string>,
): boolean => {
  if (!listId || listId === 'all') return true
  if (listId === WATCHLIST_LIST_ID) {
    return row.isTracked || Boolean(row.listIds?.includes(WATCHLIST_LIST_ID))
  }
  if (listId === ADDRESS_BOOK_LIST_ID) {
    const inBook = addressBookSet ? addressBookSet.has(row.address.trim().toLowerCase()) : false
    return inBook || Boolean(row.listIds?.includes(ADDRESS_BOOK_LIST_ID))
  }
  return Boolean(row.listIds?.includes(listId))
}

export const assignAddressesToNamedList = async (params: {
  listId: string
  items: ReadonlyArray<{
    id?: string | null
    address: string
    chain: string
    chainFamily?: ChainFamily
    label: string
    existingListIds?: readonly string[]
  }>
}): Promise<{ updatedCount: number }> => {
  const { listId, items } = params
  if (!listId || items.length === 0) return { updatedCount: 0 }
  const isWatchlist = listId === WATCHLIST_LIST_ID
  const isAddressBook = listId === ADDRESS_BOOK_LIST_ID
  const nowIso = new Date().toISOString()

  let updatedCount = 0
  await Promise.all(
    items.map(async (item) => {
      const nextListIds = mergeListIds(item.existingListIds ? [...item.existingListIds] : undefined, [listId])
      if (isAddressBook) {
        await upsertAddressBookEntryClient({
          address: item.address,
          label: item.label,
          group: 'Address Book',
          note: '',
          source: 'wallets',
        }).catch(() => null)
      }
      const patched = item.id
        ? await patchRemoteAddress({
            id: item.id,
            address: item.address,
            chain: item.chain,
            listIds: nextListIds,
            ...(isWatchlist ? { tracked: true, trackedAt: nowIso } : {}),
          }).catch(() => null)
        : null
      if (!patched) {
        await postRemoteAddress({
          id: item.id ?? `trk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          label: item.label,
          chain: item.chain,
          address: item.address,
          type: 'watch',
          tracked: isWatchlist,
          ...(isWatchlist ? { trackedAt: nowIso } : {}),
          listIds: nextListIds,
        }).catch(() => null)
      }
      updatedCount += 1
    }),
  )
  return { updatedCount }
}
