// lib/named-lists.ts — Named Lists (Watchlist, Address Book, custom lists) with MongoDB persistence for Sheet and MongoDB wallets
import { type AddressBookEntry, readAddressBookEntries, saveLocalAddressBook } from '@/lib/address-book'
import {
  ALL_WALLETS_LIST_ID, ADDRESS_BOOK_LIST_ID, BUILT_IN_NAMED_LISTS, type NamedListDefinition,
  type NamedListMemberRecord, type NamedListTargetItem, ServerListsResponseSchema, WATCHLIST_LIST_ID,
} from '@/lib/named-lists-definitions'
import { getNamedListColorClasses, NAMED_LIST_COLOR_PALETTE } from '@/lib/named-lists-colors'
import {
  loadCustomListsFromStorage, loadLocalMemberRecords, loadLocalMembersMap,
  makeMemberKey, persistLocalMemberRecords, persistLocalMembersMap, saveCustomListsToStorage,
} from '@/lib/named-lists-storage'
import { formatVietnamIsoTimestamp } from '@/lib/vietnam-time'
import { useWalletStore } from '@/store/wallets'
import type { NamedListColor, UnifiedWalletRow } from '@/types/wallet'

export {
  ALL_WALLETS_LIST_ID, ADDRESS_BOOK_LIST_ID, BUILT_IN_NAMED_LISTS, WATCHLIST_LIST_ID,
  type NamedListDefinition, type NamedListMemberRecord, type NamedListTargetItem, NAMED_LIST_COLOR_PALETTE, getNamedListColorClasses,
}

let memoryLists: NamedListDefinition[] | null = null
let memberListsByKey: Map<string, Set<string>> = new Map()
let serverMemberListsByKey: Map<string, Set<string>> = new Map()
let memberRecordsList: NamedListMemberRecord[] | null = null
let hydratedOnce = false
let inFlightHydration: Promise<void> | null = null
const listeners = new Set<() => void>()
const notify = (): void => { for (const fn of listeners) fn() }
const addMembershipKey = (map: Map<string, Set<string>>, rawKey: string, listId: string): void => {
  const k = rawKey.trim().toLowerCase()
  if (!k || !listId) return
  const next = map.get(k) ?? new Set<string>()
  next.add(listId); map.set(k, next)
}

export const getCustomNamedLists = (): NamedListDefinition[] => {
  if (typeof window === 'undefined') return []
  if (memoryLists) return memoryLists
  memberListsByKey = loadLocalMembersMap(); memoryLists = loadCustomListsFromStorage()
  if (!memberRecordsList) memberRecordsList = loadLocalMemberRecords()
  return memoryLists
}

export const getNamedListMemberRecords = (): NamedListMemberRecord[] => {
  if (typeof window === 'undefined') return memberRecordsList ?? []
  if (!memberRecordsList) memberRecordsList = loadLocalMemberRecords()
  return memberRecordsList
}

const saveCustomNamedListsLocal = (lists: NamedListDefinition[]): void => {
  const customOnly = lists.filter((l) => !l.builtIn)
  memoryLists = customOnly; saveCustomListsToStorage(customOnly)
}

export const getNamedLists = (): NamedListDefinition[] => [...BUILT_IN_NAMED_LISTS, ...getCustomNamedLists()]
export const subscribeNamedLists = (fn: () => void): (() => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }

const fetchAndStoreServerLists = async (): Promise<void> => {
  try {
    const res = await fetch('/api/lists', { method: 'GET', credentials: 'same-origin', cache: 'no-store' })
    if (!res.ok) return
    const parsed = ServerListsResponseSchema.safeParse(await res.json())
    if (!parsed.success) return
    const mergedMap = new Map<string, NamedListDefinition>()
    for (const l of getCustomNamedLists()) mergedMap.set(l.id, l)
    for (const s of parsed.data.lists ?? []) mergedMap.set(s.id, { id: s.id, name: s.name, color: s.color, builtIn: false, createdAt: s.createdAt })
    saveCustomNamedListsLocal(Array.from(mergedMap.values()))
    const nextMembers = new Map<string, Set<string>>()
    const nextRecords: NamedListMemberRecord[] = []
    for (const m of parsed.data.memberships ?? []) {
      const rawAddr = (m.address ?? m.addressLower ?? '').trim()
      const addrLower = (m.addressLower ?? rawAddr).toLowerCase(), chainLower = (m.chain ?? 'ethereum').trim().toLowerCase() || 'ethereum'
      const mk = (m.memberKey ?? (chainLower && addrLower ? `${chainLower}:${addrLower}` : '')).trim().toLowerCase()
      addMembershipKey(nextMembers, mk, m.listId); addMembershipKey(nextMembers, addrLower, m.listId)
      if (m.walletId) addMembershipKey(nextMembers, `id:${m.walletId.toLowerCase()}`, m.listId)
      if (rawAddr && m.listId) nextRecords.push({ listId: m.listId, address: rawAddr, chain: chainLower, ...(m.walletId ? { walletId: m.walletId } : {}) })
    }
    serverMemberListsByKey = nextMembers; memberListsByKey = nextMembers; memberRecordsList = nextRecords; hydratedOnce = true
    persistLocalMembersMap(memberListsByKey); persistLocalMemberRecords(nextRecords); notify()
  } catch {}
}

export const hydrateNamedListsFromServer = async (force: boolean = false): Promise<void> => {
  if (typeof window === 'undefined' || (!force && hydratedOnce)) return
  if (inFlightHydration && !force) return inFlightHydration
  const task: Promise<void> = fetchAndStoreServerLists().finally(() => { if (inFlightHydration === task) inFlightHydration = null })
  inFlightHydration = task
  return task
}

export const createNamedList = (name: string, color?: NamedListColor): NamedListDefinition | null => {
  const trimmed = name.trim().slice(0, 32)
  if (!trimmed) return null
  const current = getCustomNamedLists(), existing = getNamedLists().find((l) => l.name.toLowerCase() === trimmed.toLowerCase())
  if (existing) return existing
  const pickedColor = color ?? NAMED_LIST_COLOR_PALETTE[current.length % NAMED_LIST_COLOR_PALETTE.length] ?? 'violet'
  const slug = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'list'
  const created: NamedListDefinition = { id: `list-${slug}-${Date.now().toString(36)}`, name: trimmed, color: pickedColor, builtIn: false, createdAt: formatVietnamIsoTimestamp() }
  saveCustomNamedListsLocal([...current, created]); notify()
  void fetch('/api/lists', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'createList', id: created.id, name: created.name, color: created.color }) }).catch(() => {})
  return created
}

export const deleteNamedList = (id: string): void => {
  saveCustomNamedListsLocal(getCustomNamedLists().filter((l) => l.id !== id))
  for (const set of memberListsByKey.values()) set.delete(id)
  memberRecordsList = getNamedListMemberRecords().filter((r) => r.listId !== id)
  persistLocalMembersMap(memberListsByKey); persistLocalMemberRecords(memberRecordsList); notify()
  void fetch('/api/lists', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'deleteList', listId: id }) }).catch(() => {})
}

export const getServerMemberListIdsForRow = (
  row: Pick<UnifiedWalletRow, 'walletId' | 'trackedId' | 'address' | 'chain' | 'chains'>,
): string[] => {
  const matched = new Set<string>(), addrLower = row.address.trim().toLowerCase()
  const keys = [
    makeMemberKey(row.chain, row.address), ...(row.chains ?? []).map((c) => makeMemberKey(c, row.address)),
    addrLower, ...(row.walletId ? [`id:${row.walletId.toLowerCase()}`] : []), ...(row.trackedId ? [`id:${row.trackedId.toLowerCase()}`] : []),
  ]
  for (const key of keys) for (const id of serverMemberListsByKey.get(key) ?? []) matched.add(id)
  return Array.from(matched)
}

export const getMemberListIdsForRow = (row: Pick<UnifiedWalletRow, 'walletId' | 'address' | 'chain' | 'listIds'>): string[] => {
  const combined = new Set<string>(row.listIds ?? [])
  const mk = makeMemberKey(row.chain, row.address), addrLower = row.address.trim().toLowerCase()
  for (const id of memberListsByKey.get(mk) ?? []) combined.add(id)
  for (const id of memberListsByKey.get(addrLower) ?? []) combined.add(id)
  if (row.walletId) for (const id of memberListsByKey.get(`id:${row.walletId.toLowerCase()}`) ?? []) combined.add(id)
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
    const existing = readAddressBookEntries(), seen = new Set(existing.map((e) => e.address.toLowerCase())), nowIso = formatVietnamIsoTimestamp()
    const toAdd: AddressBookEntry[] = items
      .filter((it) => !seen.has(it.address.toLowerCase()))
      .map((it) => ({ id: crypto.randomUUID(), address: it.address, label: it.label || 'Wallet', group: 'Address Book', note: '', source: 'wallets', updatedAt: nowIso }))
    if (toAdd.length > 0) saveLocalAddressBook([...toAdd, ...existing])
  }
  const nextRecords = [...getNamedListMemberRecords()]
  for (const item of items) {
    const mk = makeMemberKey(item.chain, item.address), addrLower = item.address.trim().toLowerCase()
    const keys = [mk, addrLower, ...(item.id ? [`id:${item.id.toLowerCase()}`] : [])]
    for (const k of keys) {
      const prev = memberListsByKey.get(k) ?? new Set<string>(item.existingListIds ?? [])
      const next = mode === 'move' ? new Set<string>(Array.from(prev).filter((id) => id === WATCHLIST_LIST_ID || id === ADDRESS_BOOK_LIST_ID)) : new Set<string>(prev)
      if (listId !== ALL_WALLETS_LIST_ID) next.add(listId)
      memberListsByKey.set(k, next); serverMemberListsByKey.set(k, next)
    }
    if (listId !== ALL_WALLETS_LIST_ID && !nextRecords.some((r) => r.listId === listId && r.address.toLowerCase() === addrLower)) {
      nextRecords.push({ listId, address: item.address.trim(), chain: (item.chain ?? 'ethereum').trim().toLowerCase(), ...(item.id ? { walletId: item.id } : {}), ...(item.label ? { label: item.label } : {}) })
    }
  }
  memberRecordsList = nextRecords
  persistLocalMembersMap(memberListsByKey); persistLocalMemberRecords(nextRecords)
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
    const res = await fetch('/api/lists', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: mode === 'move' ? 'moveMembers' : 'addMembers', listId,
        members: items.map((it) => ({ ...(it.id ? { walletId: it.id } : {}), address: it.address, chain: it.chain ?? 'ethereum' })),
      }),
    })
    if (res.ok) await hydrateNamedListsFromServer(true)
  } catch {}
  return { updatedCount: items.length }
}

export const assignAddressesToNamedList = (params: { listId: string; items: readonly NamedListTargetItem[] }): Promise<{ updatedCount: number }> =>
  applyListMembershipChange({ ...params, mode: 'add' })

export const moveAddressesToNamedList = (params: { listId: string; items: readonly NamedListTargetItem[] }): Promise<{ updatedCount: number }> =>
  applyListMembershipChange({ ...params, mode: 'move' })
