// lib/named-lists.ts — Named Lists (Watchlist, Address Book, custom lists) with MongoDB persistence for Sheet and MongoDB wallets
import { z } from 'zod'
import { readAddressBookEntries, saveLocalAddressBook } from '@/lib/address-book'
import { useWalletStore } from '@/store/wallets'
import type { ChainFamily, NamedListColor, UnifiedWalletRow } from '@/types/wallet'

export const ALL_WALLETS_LIST_ID = 'all'
export const WATCHLIST_LIST_ID = 'watchlist'
export const ADDRESS_BOOK_LIST_ID = 'address-book'
const NAMED_LISTS_STORAGE_KEY = 'ledgerly_named_lists_v1'
const LIST_MEMBERS_STORAGE_KEY = 'ledgerly_named_list_members_v1'

export const NAMED_LIST_COLOR_PALETTE: readonly NamedListColor[] = [
  'emerald', 'sky', 'amber', 'violet', 'rose', 'indigo', 'cyan',
]

export interface NamedListDefinition {
  id: string; name: string; color: NamedListColor; builtIn: boolean; createdAt: string
}

export interface NamedListTargetItem {
  id?: string | null; address: string; chain?: string; chainFamily?: ChainFamily; label?: string; existingListIds?: string[]
}

export const BUILT_IN_NAMED_LISTS: readonly NamedListDefinition[] = [
  { id: WATCHLIST_LIST_ID, name: 'Watchlist', color: 'emerald', builtIn: true, createdAt: '2025-01-01T00:00:00.000Z' },
  { id: ADDRESS_BOOK_LIST_ID, name: 'Address Book', color: 'sky', builtIn: true, createdAt: '2025-01-01T00:00:00.000Z' },
]

const CustomListSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(32),
  color: z.enum(['emerald', 'sky', 'amber', 'violet', 'rose', 'indigo', 'cyan']),
  createdAt: z.string(),
})

const ServerListsResponseSchema = z.object({
  ok: z.boolean().optional(),
  lists: z.array(CustomListSchema).optional(),
  memberships: z.array(z.object({
    listId: z.string(), memberKey: z.string(), walletId: z.string().optional(), addressLower: z.string(), chain: z.string(),
  })).optional(),
})

let memoryLists: NamedListDefinition[] | null = null
let memberListsByKey: Map<string, Set<string>> = new Map()
let hydratedOnce = false
const listeners = new Set<() => void>()
const notify = (): void => { for (const fn of listeners) fn() }

const makeMemberKey = (chain: string | undefined, address: string): string =>
  `${(chain ?? 'ethereum').trim().toLowerCase() || 'ethereum'}:${address.trim().toLowerCase()}`

const loadLocalMembersIntoMap = (): void => {
  if (typeof window === 'undefined') return
  try {
    const raw = window.localStorage.getItem(LIST_MEMBERS_STORAGE_KEY)
    if (!raw) return
    const parsed = z.record(z.string(), z.array(z.string())).safeParse(JSON.parse(raw))
    if (!parsed.success) return
    for (const [k, ids] of Object.entries(parsed.data)) {
      memberListsByKey.set(k, new Set(ids))
    }
  } catch {}
}

const persistLocalMembersMap = (): void => {
  if (typeof window === 'undefined') return
  try {
    const obj: Record<string, string[]> = {}
    for (const [k, set] of memberListsByKey.entries()) {
      if (set.size > 0) obj[k] = Array.from(set)
    }
    window.localStorage.setItem(LIST_MEMBERS_STORAGE_KEY, JSON.stringify(obj))
  } catch {}
}

export const getCustomNamedLists = (): NamedListDefinition[] => {
  if (typeof window === 'undefined') return []
  if (memoryLists) return memoryLists
  loadLocalMembersIntoMap()
  try {
    const raw = window.localStorage.getItem(NAMED_LISTS_STORAGE_KEY)
    if (!raw) { memoryLists = []; return [] }
    const parsed = z.array(CustomListSchema).safeParse(JSON.parse(raw))
    if (!parsed.success) { memoryLists = []; return [] }
    memoryLists = parsed.data.map((d) => ({ ...d, builtIn: false }))
    return memoryLists
  } catch { memoryLists = []; return [] }
}

const saveCustomNamedListsLocal = (lists: NamedListDefinition[]): void => {
  const customOnly = lists.filter((l) => !l.builtIn)
  memoryLists = customOnly
  if (typeof window !== 'undefined') {
    try { window.localStorage.setItem(NAMED_LISTS_STORAGE_KEY, JSON.stringify(customOnly)) } catch {}
  }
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
    persistLocalMembersMap()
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
  persistLocalMembersMap()
  notify()
  void fetch('/api/lists', {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'deleteList', listId: id }),
  }).catch(() => {})
}

export const getNamedListColorClasses = (color: NamedListColor, active: boolean): string => {
  if (active) {
    switch (color) {
      case 'emerald': return 'bg-emerald-400 text-slate-950 border-emerald-400'
      case 'sky': return 'bg-sky-400 text-slate-950 border-sky-400'
      case 'amber': return 'bg-amber-400 text-slate-950 border-amber-400'
      case 'violet': return 'bg-violet-400 text-slate-950 border-violet-400'
      case 'rose': return 'bg-rose-400 text-slate-950 border-rose-400'
      case 'indigo': return 'bg-indigo-400 text-slate-950 border-indigo-400'
      case 'cyan': return 'bg-cyan-400 text-slate-950 border-cyan-400'
    }
  }
  switch (color) {
    case 'emerald': return 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40 hover:bg-emerald-900/60'
    case 'sky': return 'bg-sky-950/60 text-sky-300 border-sky-500/40 hover:bg-sky-900/60'
    case 'amber': return 'bg-amber-950/60 text-amber-300 border-amber-500/40 hover:bg-amber-900/60'
    case 'violet': return 'bg-violet-950/60 text-violet-300 border-violet-500/40 hover:bg-violet-900/60'
    case 'rose': return 'bg-rose-950/60 text-rose-300 border-rose-500/40 hover:bg-rose-900/60'
    case 'indigo': return 'bg-indigo-950/60 text-indigo-300 border-indigo-500/40 hover:bg-indigo-900/60'
    case 'cyan': return 'bg-cyan-950/60 text-cyan-300 border-cyan-500/40 hover:bg-cyan-900/60'
  }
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
    const toAdd = items.filter((it) => !seen.has(it.address.toLowerCase())).map((it) => ({
      id: crypto.randomUUID(),
      address: it.address,
      label: it.label || 'Wallet',
      group: 'Address Book',
      note: '',
      source: 'wallets' as const,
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
  persistLocalMembersMap()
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
