// lib/pickable-wallets.ts — Fast O(N+M) Mongo+Sheet wallet & list merger, shared Sheet loader cache, and filter helpers for PickFromWallets
import type { AddressBookEntry } from '@/lib/address-book'
import { DEFAULT_DERIVATION_PATH } from '@/lib/derive'
import {
  ALL_WALLETS_LIST_ID, ADDRESS_BOOK_LIST_ID, WATCHLIST_LIST_ID,
  type NamedListDefinition, type NamedListMemberRecord,
} from '@/lib/named-lists-definitions'
import { getCachedWalletBalance } from '@/lib/rpc'
import { mergeEffectiveWalletsForList } from '@/lib/sheets/vault-sheet-helpers'
import { isWalletMarkedDeleted, resolveWalletStorageOrigin } from '@/lib/sheets/wallet-origin'
import { getInMemorySheetWallets, loadWalletsFromSheet } from '@/lib/sheets/wallets-sync'
import { getFamilyAddressKey, mergeBalancesMaps, mergeChainsList, mergeChainTypesMaps, mergeListIds, mergeNotes, mergeTags, migrateTrackedAddressesList, migrateWalletsList } from '@/lib/wallet-family-migration'
import { inferBitcoinAddressType, inferChainFamily, migrateWalletChainSlug, pickNewerBalanceSnapshot } from '@/lib/wallet-store-helpers'
import type { PersistedBalanceSnapshot, RemoteAddressDto, TrackedAddress, UnifiedWalletRow, Wallet } from '@/types/wallet'

export interface PickableWalletOption {
  rowKey: string; walletId: string | null; address: string; label: string; chain: string
  chainFamily: UnifiedWalletRow['chainFamily']; batchTag: string; isFunded: boolean; isWatch: boolean
  isTracked: boolean; listIds: string[]; serverListIds?: string[]; storageOrigin?: UnifiedWalletRow['storageOrigin']
}

const EMPTY_SET: ReadonlySet<string> = new Set()
const NON_EVM_CHAINS: ReadonlySet<string> = new Set(['bitcoin', 'solana', 'tron', 'aptos', 'ton', 'sui', 'near', 'cardano', 'polkadot', 'cosmos', 'xrp', 'litecoin', 'dogecoin', 'bch'])

let sheetLoadedOnce = false
let sheetLoading = false
let inFlightSheetLoad: Promise<RemoteAddressDto[]> | null = null
const sheetCacheListeners = new Set<() => void>()

const notifySheetListeners = (): void => { for (const fn of sheetCacheListeners) fn() }

export const subscribeSheetWalletsCache = (fn: () => void): (() => void) => {
  sheetCacheListeners.add(fn); return () => { sheetCacheListeners.delete(fn) }
}

export const isSheetWalletsCacheLoading = (): boolean => sheetLoading
export const hasLoadedSheetWalletsOnce = (): boolean => sheetLoadedOnce

export const ensureSheetWalletsLoaded = async (force: boolean = false): Promise<RemoteAddressDto[]> => {
  const existing = getInMemorySheetWallets()
  if (!force && (sheetLoadedOnce || existing.length > 0)) { sheetLoadedOnce = true; return existing }
  if (inFlightSheetLoad) return inFlightSheetLoad
  sheetLoading = true; notifySheetListeners()
  inFlightSheetLoad = loadWalletsFromSheet({ forceRefresh: force })
    .then((res) => res.items)
    .catch(() => getInMemorySheetWallets())
    .finally(() => { sheetLoadedOnce = true; sheetLoading = false; inFlightSheetLoad = null; notifySheetListeners() })
  return inFlightSheetLoad
}

const isPositivePersistedSnapshot = (snap?: PersistedBalanceSnapshot | null): boolean => {
  if (!snap) return false
  const e = parseFloat(typeof snap.eth === 'string' ? snap.eth : snap.eth.formatted || '0') || 0
  const u1 = parseFloat(typeof snap.usdt === 'string' ? snap.usdt : snap.usdt.formatted || '0') || 0
  const u2 = parseFloat(typeof snap.usdc === 'string' ? snap.usdc : snap.usdc.formatted || '0') || 0
  return e > 0 || u1 > 0 || u2 > 0
}

const checkRowIsFunded = (row: UnifiedWalletRow): boolean => {
  const cached = getCachedWalletBalance(row.chain, row.address)
  if (cached) {
    const e = parseFloat(cached.entry.eth || '0') || 0, u1 = parseFloat(cached.entry.usdt || '0') || 0, u2 = parseFloat(cached.entry.usdc || '0') || 0
    if (e > 0 || u1 > 0 || u2 > 0) return true
  }
  if (isPositivePersistedSnapshot(row.persistedBalance)) return true
  if (row.persistedBalances) {
    for (const snap of Object.values(row.persistedBalances)) if (isPositivePersistedSnapshot(snap)) return true
  }
  return false
}

const extractSimpleBatchTag = (label: string, isTrackedOnly: boolean, path?: string): string => {
  if (path?.startsWith('watch:')) return path.slice(6).trim() || 'Watch'
  if (path === 'watch-only') return 'Watch'
  const canonical = label.trim().match(/^(.+)-([A-Za-z0-9_]+)-(\d+)$/)
  if (canonical?.[1]) return canonical[1].trim()
  return isTrackedOnly ? 'Watch' : 'Wallet'
}

export const buildPickableUnifiedRows = (params: {
  wallets: readonly Wallet[]
  sheetWallets: readonly RemoteAddressDto[]
  trackedAddresses: readonly TrackedAddress[]
  listMemberRecords?: readonly NamedListMemberRecord[]
  addressBookEntries?: readonly AddressBookEntry[]
}): UnifiedWalletRow[] => {
  const mergedWallets = mergeEffectiveWalletsForList('mongodb', params.wallets, params.sheetWallets)
  const mergedKeys = new Set(mergedWallets.map((w) => `${w.chain.toLowerCase()}:${w.address.toLowerCase()}`))
  for (const w of params.wallets) {
    if (isWalletMarkedDeleted({ walletId: w.id, address: w.address })) continue
    const k = `${w.chain.toLowerCase()}:${w.address.toLowerCase()}`
    if (!mergedKeys.has(k)) { mergedKeys.add(k); mergedWallets.push(w) }
  }
  const migratedWallets = migrateWalletsList(mergedWallets).merged
  const migratedTracked = migrateTrackedAddressesList(params.trackedAddresses.filter((t) => !isWalletMarkedDeleted({ walletId: t.id, address: t.address }))).merged
  const trackedByKey = new Map<string, TrackedAddress>()
  for (const t of migratedTracked) trackedByKey.set(getFamilyAddressKey(t.chainFamily ?? inferChainFamily(t), t.address), t)

  const map = new Map<string, UnifiedWalletRow>()
  for (const w of migratedWallets) {
    const fam = inferChainFamily(w), chain = migrateWalletChainSlug({ ...w, chainFamily: fam }), key = getFamilyAddressKey(fam, w.address)
    const match = trackedByKey.get(key), path = w.derivationPath || match?.derivationPath || (fam === 'bitcoin' ? "m/84'/0'/0'/0/0" : DEFAULT_DERIVATION_PATH)
    const isExplicitWatch = path.startsWith('watch:') || path === 'watch-only' || (w.storageOrigin === 'sheet' && w.hasSecret === false)
    const isKeyPath = w.type === 'key' || path === 'vanity/secp256k1' || path.startsWith('key/') || path.startsWith('wif/')
    const walletType: 'seed' | 'key' | 'watch' = isExplicitWatch ? 'watch' : isKeyPath ? 'key' : 'seed'
    const listIds = mergeListIds(w.listIds, match?.listIds), tags = mergeTags(w.tags, match?.tags), notes = mergeNotes(w.notes, match?.note)
    const storageOrigin = resolveWalletStorageOrigin({ walletId: w.id, address: w.address, storageOrigin: w.storageOrigin })
    const persistedBalances = mergeBalancesMaps(w.balances, match?.balances, w.balance, chain, match?.balance, match?.chain)
    const chainTypes = mergeChainTypesMaps(w.chainTypes, match?.chainTypes), chains = mergeChainsList(w.chains, match?.chains, chain)
    map.set(key, {
      rowKey: key, walletId: w.id, trackedId: match?.id ?? null, label: w.label, batchId: w.batchId ?? null, batchTag: w.batchTag?.trim() || extractSimpleBatchTag(w.label, false, path),
      address: w.address, chain, chains: chains.length > 0 ? chains : [chain], chainFamily: fam,
      ...(inferBitcoinAddressType({ ...w, chain, chainFamily: fam }) ? { addressType: inferBitcoinAddressType({ ...w, chain, chainFamily: fam }) } : {}),
      ...(tags.length > 0 ? { tags } : {}), ...(listIds.length > 0 ? { listIds } : {}), ...(notes ? { notes } : {}), ...(storageOrigin ? { storageOrigin } : {}),
      derivationPath: path, walletType, secretState: isExplicitWatch ? 'watch-only' : 'stored', hasSecret: !isExplicitWatch, isSeedWallet: walletType === 'seed',
      isTracked: Boolean(match?.tracked), trackedAt: match?.trackedAt ?? null, createdAt: w.createdAt, updatedAt: w.updatedAt ?? w.createdAt, exportedAt: w.exportedAt ?? null,
      verifiedRestore: Boolean(w.verifiedRestore), persistedBalance: pickNewerBalanceSnapshot(w.balance, match?.balance), persistedBalances, ...(Object.keys(chainTypes).length > 0 ? { chainTypes } : {}),
    })
  }
  for (const t of migratedTracked) {
    const fam = inferChainFamily(t), chain = migrateWalletChainSlug({ ...t, chainFamily: fam }), key = getFamilyAddressKey(fam, t.address)
    if (map.has(key)) continue
    const path = t.derivationPath ?? 'watch:Watch', storageOrigin = resolveWalletStorageOrigin({ walletId: t.id, address: t.address, storageOrigin: t.storageOrigin })
    map.set(key, {
      rowKey: key, walletId: null, trackedId: t.id, label: t.label, batchId: t.batchId ?? null, batchTag: extractSimpleBatchTag(t.label, true, path),
      address: t.address, chain, chains: [chain], chainFamily: fam, ...(t.tags?.length ? { tags: t.tags } : {}), ...(t.listIds?.length ? { listIds: t.listIds } : {}),
      ...(t.note ? { notes: t.note } : {}), ...(storageOrigin ? { storageOrigin } : {}), derivationPath: path, walletType: 'watch',
      secretState: 'watch-only', hasSecret: false, isSeedWallet: false, isTracked: t.tracked, trackedAt: t.trackedAt ?? null,
      createdAt: t.createdAt, updatedAt: t.updatedAt ?? t.createdAt, exportedAt: null, verifiedRestore: false, persistedBalance: t.balance ?? null,
      persistedBalances: mergeBalancesMaps(t.balances, undefined, t.balance, chain),
    })
  }
  const nowIso = new Date().toISOString()
  for (const m of params.listMemberRecords ?? []) {
    if (!m.address?.trim() || isWalletMarkedDeleted({ walletId: m.walletId, address: m.address })) continue
    const fam = inferChainFamily({ chain: m.chain, address: m.address }), chain = migrateWalletChainSlug({ chain: m.chain, chainFamily: fam, address: m.address }), key = getFamilyAddressKey(fam, m.address), ex = map.get(key)
    if (ex) map.set(key, { ...ex, listIds: mergeListIds(ex.listIds, [m.listId]), isTracked: ex.isTracked || m.listId === WATCHLIST_LIST_ID, storageOrigin: 'mongodb' })
    else map.set(key, { rowKey: key, walletId: m.walletId ?? null, trackedId: m.walletId ?? `list-${m.listId}-${m.address.slice(0, 8)}`, label: m.label?.trim() || `${m.address.slice(0, 6)}…${m.address.slice(-4)}`, batchId: null, batchTag: m.listId === WATCHLIST_LIST_ID ? 'Watch' : 'List', address: m.address.trim(), chain, chains: [chain], chainFamily: fam, listIds: [m.listId], storageOrigin: 'mongodb', derivationPath: 'watch:List', walletType: 'watch', secretState: 'watch-only', hasSecret: false, isSeedWallet: false, isTracked: m.listId === WATCHLIST_LIST_ID, trackedAt: null, createdAt: nowIso, updatedAt: nowIso, exportedAt: null, verifiedRestore: false, persistedBalance: null })
  }
  for (const ab of params.addressBookEntries ?? []) {
    if (!ab.address?.trim() || isWalletMarkedDeleted({ address: ab.address })) continue
    const fam = inferChainFamily({ address: ab.address }), chain = migrateWalletChainSlug({ chainFamily: fam, address: ab.address }), key = getFamilyAddressKey(fam, ab.address), ex = map.get(key)
    if (ex) map.set(key, { ...ex, listIds: mergeListIds(ex.listIds, [ADDRESS_BOOK_LIST_ID]), storageOrigin: 'mongodb' })
    else map.set(key, { rowKey: key, walletId: null, trackedId: ab.id, label: ab.label?.trim() || `${ab.address.slice(0, 6)}…${ab.address.slice(-4)}`, batchId: null, batchTag: ab.group?.trim() || 'Address Book', address: ab.address.trim(), chain, chains: [chain], chainFamily: fam, listIds: [ADDRESS_BOOK_LIST_ID], ...(ab.note ? { notes: ab.note } : {}), storageOrigin: 'mongodb', derivationPath: 'watch:AddressBook', walletType: 'watch', secretState: 'watch-only', hasSecret: false, isSeedWallet: false, isTracked: false, trackedAt: null, createdAt: ab.updatedAt || nowIso, updatedAt: ab.updatedAt || nowIso, exportedAt: null, verifiedRestore: false, persistedBalance: null })
  }
  return Array.from(map.values())
}

export const buildPickableWalletOptions = (
  rows: UnifiedWalletRow[],
  options?: { evmOnly?: boolean; ownWalletsOnly?: boolean; chainFilter?: string; getMemberListIds?: (row: UnifiedWalletRow) => string[]; getServerMemberListIds?: (row: UnifiedWalletRow) => string[] },
): PickableWalletOption[] => {
  const seen = new Set<string>(), out: PickableWalletOption[] = [], targetChain = options?.chainFilter?.trim().toLowerCase()
  for (const row of rows) {
    if (options?.ownWalletsOnly && row.walletType === 'watch') continue
    if (options?.evmOnly && row.chainFamily !== 'evm') continue
    if (targetChain && targetChain !== 'all') {
      const matchesChain = row.chain.toLowerCase() === targetChain || (row.chainFamily === 'evm' && !NON_EVM_CHAINS.has(targetChain))
      if (!matchesChain) continue
    }
    const dedupKey = `${row.chainFamily}:${row.address.trim().toLowerCase()}`
    if (seen.has(dedupKey)) continue
    seen.add(dedupKey)
    const resolvedLists = options?.getMemberListIds ? options.getMemberListIds(row) : (row.listIds ?? [])
    const serverListIds = options?.getServerMemberListIds ? options.getServerMemberListIds(row) : []
    out.push({
      rowKey: row.rowKey, walletId: row.walletId, address: row.address, label: row.label, chain: row.chain,
      chainFamily: row.chainFamily, batchTag: row.batchTag, isFunded: checkRowIsFunded(row), isWatch: row.walletType === 'watch',
      isTracked: row.isTracked, listIds: resolvedLists, serverListIds, ...(row.storageOrigin ? { storageOrigin: row.storageOrigin } : {}),
    })
  }
  return out.sort((a, b) => (a.isFunded !== b.isFunded ? (a.isFunded ? -1 : 1) : a.label.localeCompare(b.label)))
}

export const optionMatchesNamedList = (opt: PickableWalletOption, listId: string, addressBookSet: ReadonlySet<string>): boolean => {
  if (!listId || listId === ALL_WALLETS_LIST_ID) return true
  if (listId === WATCHLIST_LIST_ID) return opt.isTracked || opt.listIds.includes(WATCHLIST_LIST_ID) || (opt.serverListIds ?? []).includes(WATCHLIST_LIST_ID)
  if (listId === ADDRESS_BOOK_LIST_ID) return addressBookSet.has(opt.address.trim().toLowerCase()) || opt.listIds.includes(ADDRESS_BOOK_LIST_ID) || (opt.serverListIds ?? []).includes(ADDRESS_BOOK_LIST_ID)
  return opt.listIds.includes(listId) || (opt.serverListIds ?? []).includes(listId)
}

export const computePickableListCounts = (options: readonly PickableWalletOption[], lists: readonly NamedListDefinition[], addressBookSet: ReadonlySet<string>): Record<string, number> => {
  const counts: Record<string, number> = { [ALL_WALLETS_LIST_ID]: options.length }
  for (const l of lists) counts[l.id] = 0
  for (const opt of options) for (const l of lists) if (optionMatchesNamedList(opt, l.id, addressBookSet)) counts[l.id] = (counts[l.id] ?? 0) + 1
  return counts
}

export const filterPickableWallets = (options: PickableWalletOption[], query: string, listId: string = ALL_WALLETS_LIST_ID, addressBookSet: ReadonlySet<string> = EMPTY_SET): PickableWalletOption[] => {
  const q = query.trim().toLowerCase(), needsListFilter = Boolean(listId && listId !== ALL_WALLETS_LIST_ID)
  if (!q && !needsListFilter) return options
  return options.filter((item) => {
    if (needsListFilter && !optionMatchesNamedList(item, listId, addressBookSet)) return false
    if (!q) return true
    return item.label.toLowerCase().includes(q) || item.address.toLowerCase().includes(q) ||
      item.chain.toLowerCase().includes(q) || item.batchTag.toLowerCase().includes(q) ||
      (q === 'funded' && item.isFunded) || (q === 'watch' && item.isWatch)
  })
}
