// lib/named-lists.ts — Named Lists (Watchlist, Address Book, custom lists) with MongoDB persistence for Sheet and MongoDB wallets
import { type AddressBookEntry, readAddressBookEntries, saveLocalAddressBook } from '@/lib/address-book'
import {
  ALL_WALLETS_LIST_ID,
  ADDRESS_BOOK_LIST_ID,
  BUILT_IN_NAMED_LISTS,
  type NamedListDefinition,
  type NamedListTargetItem,
  ServerListsResponseSchema,
  WATCHLIST_LIST_ID,
} from '@/lib/named-lists-definitions'
import { getNamedListColorClasses, NAMED_LIST_COLOR_PALETTE } from '@/lib/named-lists-colors'
import {
  loadCustomListsFromStorage,
  loadLocalMembersMap,
  makeMemberKey,
  persistLocalMembersMap,
  saveCustomListsToStorage,
} from '@/lib/named-lists-storage'
import { useWalletStore } from '@/store/wallets'
import type { NamedListColor, UnifiedWalletRow } from '@/types/wallet'

export {
  ALL_WALLETS_LIST_ID,
  ADDRESS_BOOK_LIST_ID,
  BUILT_IN_NAMED_LISTS,
  WATCHLIST_LIST_ID,
  type NamedListDefinition,
  type NamedListTargetItem,
  NAMED_LIST_COLOR_PALETTE,
  getNamedListColorClasses,
}

let memoryLists: NamedListDefinition[] | null = null
let memberListsByKey: Map<string, Set<string>> = new Map()
let hydratedOnce = false
const listeners = new Set<() => void>()
const notify = (): void => { for (const fn of listeners) fn() }

export const getCustomNamedLists = (): NamedListDefinition[] => {
  if (typeof window === 'undefined') return []
  if (memoryLists) return memoryLists
  memberListsByKey = loadLocalMembersMap()
  memoryLists = loadCustomListsFromStorage()
  return memoryLists
}

const saveCustomNamedListsLocal = (lists: NamedListDefinition[]): void => {
  const customOnly = lists.filter((l) => !l.builtIn)
  memoryLists = customOnly
  saveCustomListsToStorage(customOnly)
}

export const getNamedLists = (): NamedListDefinition[] => [...BUILT_IN_NAMED_LISTS, ...getCustomNamedLists()]

export const subscribeNamedLists = (fn: () => void): (() => void) => {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

export const hydrateNamedListsFromServer = async (force: boolean = false): Promise<void> => {
  if (typeof window === 'undefined' || (hydratedOnce && !force)) return
  hydratedOnce = true
  try {
    const res = await fetch('/api/lists', { method: 'GET', credentials: 'same-origin', cache: 'no-store' })
    if (!res.ok) return
    const parsed = ServerListsResponseSchema.safeParse(await res.json())
    if (!parsed.success) return
    const localLists = getCustomNamedLists()
    const mergedMap = new Map<string, NamedListDefinition>()
    for (const l of localLists) mergedMap.set(l.id, l)
    for (const s of parsed.data.lists ?? []) {
      mergedMap.set(s.id, { id: s.id, name: s.name, color: s.color, builtIn: false, createdAt: s.createdAt })
    }
    saveCustomNamedListsLocal(Array.from(mergedMap.values()))

    const nextMembers = new Map<string, Set<string>>()
    for (const m of parsed.data.memberships ?? []) {
      const k1 = m.memberKey.toLowerCase(), k2 = m.addressLower.toLowerCase()
      nextMembers.set(k1, new Set([...(nextMembers.get(k1) ?? []), m.listId]))
      nextMembers.set(k2, new Set([...(nextMembers.get(k2) ?? []), m.listId]))
      if (m.walletId) nextMembers.set(`id:${m.walletId}`, new Set([...(nextMembers.get(`id:${m.walletId}`) ?? []), m.listId]))
    }
    memberListsByKey = nextMembers
    persistLocalMembersMap(memberListsByKey)
    notify()
  } catch {}
}

export const createNamedList = (name: string, color?: NamedListColor): NamedListDefinition | null => {
  const trimmed = name.trim().slice(0, 32)
  if (!trimmed) return null
  const current = getCustomNamedLists()
  const existing = getNamedLists().find((l) => l.name.toLowerCase() === trimmed.toLowerCase())
  if (existing) return existing
  const pickedColor = color ?? NAMED_LIST_COLOR_PALETTE[current.length % NAMED_LIST_COLOR_PALETTE.length] ?? 'violet'
  const slug = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'list'
  const created: NamedListDefinition = {
    id: `list-${slug}-${Date.now().toString(36)}`, name: trimmed, color: pickedColor, builtIn: false, createdAt: new Date().toISOString(),
  }
  saveCustomNamedListsLocal([...current, created])
  notify()
  void fetch('/api/lists', {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'createList', id: created.id, name: created.name, color: created.color }),
  }).catch(() => {})
  return created
}

export const deleteNamedList = (id: string): void => {
  const current = getCustomNamedLists()
  saveCustomNamedListsLocal(current.filter((l) => l.id !== id))
  for (const set of memberListsByKey.values()) set.delete(id)
  persistLocalMembersMap(memberListsByKey)
  notify()
  void fetch('/api/lists', {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'deleteList', listId: id }),
  }).catch(() => {})
}

export const getMemberListIdsForRow = (row: Pick<UnifiedWalletRow, 'walletId' | 'address' | 'chain' | 'listIds'>): string[] => {
  const combined = new Set<string>(row.listIds ?? [])
  const mk = makeMemberKey(row.chain, row.address), addrLower = row.address.trim().toLowerCase()
  for (const id of memberListsByKey.get(mk) ?? []) combined.add(id)
  for (const id of memberListsByKey.get(addrLower) ?? []) combined.add(id)
  if (row.walletId) for (const id of memberListsByKey.get(`id:${row.walletId}`) ?? []) combined.add(id)
  return Array.from(combined)
}

export const rowBelongsToNamedList = (row: UnifiedWalletRow, listId: string, addressBookSet: ReadonlySet<string>): boolean => {
  if (!listId || listId === ALL_WALLETS_LIST_ID) return true
  if (listId === WATCHLIST_LIST_ID) return row.isTracked || getMemberListIdsForRow(row).includes(WATCHLIST_LIST_ID)
  if (listId === ADDRESS_BOOK_LIST_ID) return addressBookSet.has(row.address.trim().toLowerCase()) || getMemberListIdsForRow(row).includes(ADDRESS_BOOK_LIST_ID)
  return getMemberListIdsForRow(row).includes(listId)
}

const applyListMembershipChange = async (params: { listId: string; mode: 'add' | 'move'; items: readonly NamedListTargetItem[] }): Promise<{ updatedCount: number }> => {
  const { listId, mode, items } = params
  if (items.length === 0) return { updatedCount: 0 }
  if (listId === ADDRESS_BOOK_LIST_ID) {
    const existing = readAddressBookEntries()
    const seen = new Set(existing.map((e) => e.address.toLowerCase()))
    const toAdd: AddressBookEntry[] = items
      .filter((it) => !seen.has(it.address.toLowerCase()))
      .map((it) => ({
        id: crypto.randomUUID(),
        address: it.address,
        label: it.label || 'Wallet',
        group: 'Address Book',
        note: '',
        source: 'wallets',
        updatedAt: new Date().toISOString(),
      }))
    if (toAdd.length > 0) saveLocalAddressBook([...toAdd, ...existing])
  }
  for (const item of items) {
    const mk = makeMemberKey(item.chain, item.address), addrLower = item.address.trim().toLowerCase()
    const keys = [mk, addrLower, ...(item.id ? [`id:${item.id}`] : [])]
    for (const k of keys) {
      const prev = memberListsByKey.get(k) ?? new Set<string>(item.existingListIds ?? [])
      const next = mode === 'move' ? new Set<string>(Array.from(prev).filter((id) => id === WATCHLIST_LIST_ID || id === ADDRESS_BOOK_LIST_ID)) : new Set<string>(prev)
      if (listId !== ALL_WALLETS_LIST_ID) next.add(listId)
      memberListsByKey.set(k, next)
    }
  }
  persistLocalMembersMap(memberListsByKey)
  const addrToLists = new Map<string, string[]>()
  for (const item of items) {
    const mk = makeMemberKey(item.chain, item.address)
    addrToLists.set(item.address.trim().toLowerCase(), Array.from(memberListsByKey.get(mk) ?? [listId]))
  }
  useWalletStore.setState((state) => ({
    wallets: state.wallets.map((w) => { const n = addrToLists.get(w.address.trim().toLowerCase()); return n ? { ...w, listIds: n } : w }),
    trackedAddresses: state.trackedAddresses.map((t) => { const n = addrToLists.get(t.address.trim().toLowerCase()); return n ? { ...t, listIds: n, ...(listId === WATCHLIST_LIST_ID ? { tracked: true } : {}) } : t }),
  }))
  notify()
  try {
    await fetch('/api/lists', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: mode === 'move' ? 'moveMembers' : 'addMembers', listId,
        members: items.map((it) => ({ ...(it.id ? { walletId: it.id } : {}), address: it.address, chain: it.chain ?? 'ethereum' })),
      }),
    })
  } catch {}
  return { updatedCount: items.length }
}

export const assignAddressesToNamedList = (params: { listId: string; items: readonly NamedListTargetItem[] }): Promise<{ updatedCount: number }> =>
  applyListMembershipChange({ ...params, mode: 'add' })

export const moveAddressesToNamedList = (params: { listId: string; items: readonly NamedListTargetItem[] }): Promise<{ updatedCount: number }> =>
  applyListMembershipChange({ ...params, mode: 'move' })
