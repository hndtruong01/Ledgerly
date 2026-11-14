// components/vault/use-run-wallets-controller.ts — Paginated loader (first 50 + 200/page) and balance-check controller for Run Wallets
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fetchAddressBalanceQueued, persistedSnapshotToRowBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
import { normalizeChainSlug } from '@/lib/chains/registry'
import { assignAddressesToNamedList, getNamedLists, subscribeNamedLists, WATCHLIST_LIST_ID, type NamedListDefinition } from '@/lib/named-lists'
import { getCachedWalletBalance, getHourlyChecksRemaining, isAddressCheckInFlight } from '@/lib/rpc'
import { fetchBatchSecretsPaged, subscribeBatchSecrets, type BatchWalletLookupTarget } from '@/lib/secret-batch-client'
import { sheetListByRun, updateRunWalletBalanceInCache, type MergedVanityRunEntry, type RunWalletPublicItem } from '@/lib/sheets/runs-client'
import { resolveStorageBackendForSource } from '@/lib/storage-backend'
import { computeAddressSpecialnessScore } from '@/lib/storage-management'
import { selectCustomChains, selectRpcUrls, selectTokens, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'
import type { ChainConfig, WalletStorageOrigin } from '@/types/wallet'

export const RUN_WALLETS_INITIAL_LIMIT = 50, RUN_WALLETS_PAGE_LIMIT = 200, MAX_RUN_WALLETS_CHECK_PER_CLICK = 20
const resolveRunRowStorageOrigin = (item: RunWalletPublicItem): WalletStorageOrigin =>
  item.storageOrigin === 'sheet' ? 'sheet' : resolveStorageBackendForSource(item.source === 'wordlist' ? 'wordlist' : 'vanity')

export interface RunWalletsControllerState {
  loadedWallets: RunWalletPublicItem[]; totalAvailableCount: number; hasMorePages: boolean
  loading: boolean; loadingMore: boolean; isCheckingBatch: boolean; remainingChecks: number
  secretTick: number; lists: NamedListDefinition[]; targetListId: string; selectedIds: Set<string>; allSelected: boolean
  addedNotice: string | null; statusNote: string | null; customChains: ChainConfig[]
  resolvedBalances: Record<string, RowBalanceState>; rowKeyFor: (item: RunWalletPublicItem) => string
  setTargetListId: (id: string) => void; toggleSelectAll: () => void; toggleSelectRow: (id: string) => void
  loadRunWallets: (forceRefresh?: boolean) => Promise<void>; loadNextPage: () => Promise<void>
  handleAddSelectedToList: () => Promise<void>; handleCheckRow: (item: RunWalletPublicItem) => Promise<void>; handleCheckSelected: () => Promise<void>
}

export const useRunWalletsController = (run: MergedVanityRunEntry): RunWalletsControllerState => {
  const wallets = useWalletStore(selectWallets), trackedAddresses = useWalletStore(selectTrackedAddresses)
  const customChains = useWalletStore(selectCustomChains), tokens = useWalletStore(selectTokens), rpcUrls = useWalletStore(selectRpcUrls)
  const updateAddressBalance = useWalletStore((s) => s.updateAddressBalance)
  const [sheetItems, setSheetItems] = useState<RunWalletPublicItem[]>([]), [sheetTotal, setSheetTotal] = useState<number>(0)
  const [sheetHasMore, setSheetHasMore] = useState<boolean>(false), [visibleLimit, setVisibleLimit] = useState<number>(RUN_WALLETS_INITIAL_LIMIT)
  const [loading, setLoading] = useState<boolean>(true), [loadingMore, setLoadingMore] = useState<boolean>(false)
  const [secretTick, setSecretTick] = useState<number>(0), [listsTick, setListsTick] = useState<number>(0), [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const lists = useMemo(() => { void listsTick; return getNamedLists() }, [listsTick])
  const [targetListId, setTargetListId] = useState<string>(lists[0]?.id ?? WATCHLIST_LIST_ID)
  const [addedNotice, setAddedNotice] = useState<string | null>(null), [statusNote, setStatusNote] = useState<string | null>(null)
  const [balances, setBalances] = useState<Record<string, RowBalanceState>>({}), [isCheckingBatch, setIsCheckingBatch] = useState<boolean>(false)
  const [remainingChecks, setRemainingChecks] = useState<number>(() => getHourlyChecksRemaining())
  const loadSeqRef = useRef<number>(0), sheetOffsetRef = useRef<number>(0), bgActiveRef = useRef<boolean>(false)

  const appendUniqueSheetItems = useCallback((incoming: readonly RunWalletPublicItem[], replace: boolean): void => {
    setSheetItems((prev) => {
      const byAddr = new Map<string, RunWalletPublicItem>()
      if (!replace) for (const p of prev) byAddr.set(p.address.toLowerCase(), p)
      for (const item of incoming) byAddr.set(item.address.toLowerCase(), item)
      return Array.from(byAddr.values())
    })
  }, [])

  const loadRunWallets = useCallback(async (forceRefresh = false): Promise<void> => {
    const seq = loadSeqRef.current + 1; loadSeqRef.current = seq; sheetOffsetRef.current = 0; bgActiveRef.current = false
    setLoading(true); setVisibleLimit(RUN_WALLETS_INITIAL_LIMIT)
    try {
      const firstPage = await sheetListByRun({ runId: run.id, date: run.timestamp, offset: 0, limit: RUN_WALLETS_INITIAL_LIMIT, forceRefresh })
      if (loadSeqRef.current !== seq) return
      appendUniqueSheetItems(firstPage.items, true); sheetOffsetRef.current = firstPage.items.length; setSheetTotal(firstPage.total)
      const hasUncachedMore = !firstPage.complete && firstPage.items.length >= RUN_WALLETS_INITIAL_LIMIT && (firstPage.total === 0 || firstPage.items.length < firstPage.total)
      setSheetHasMore(hasUncachedMore || firstPage.items.length < firstPage.total); setLoading(false)
      let currentOffset = firstPage.items.length, keepGoing = hasUncachedMore
      bgActiveRef.current = keepGoing
      while (keepGoing && loadSeqRef.current === seq) {
        setLoadingMore(true)
        await new Promise<void>((r) => { window.setTimeout(r, 40) })
        if (loadSeqRef.current !== seq) return
        const nextPage = await sheetListByRun({ runId: run.id, date: run.timestamp, offset: currentOffset, limit: RUN_WALLETS_PAGE_LIMIT, forceRefresh: false })
        if (loadSeqRef.current !== seq) return
        if (nextPage.items.length === 0) { keepGoing = false; setSheetHasMore(false); break }
        appendUniqueSheetItems(nextPage.items, false); currentOffset += nextPage.items.length; sheetOffsetRef.current = currentOffset
        setSheetTotal((prev) => Math.max(prev, nextPage.total, currentOffset))
        keepGoing = !nextPage.complete && nextPage.items.length >= RUN_WALLETS_PAGE_LIMIT && (nextPage.total === 0 || currentOffset < nextPage.total)
        setSheetHasMore(keepGoing || currentOffset < Math.max(nextPage.total, currentOffset))
      }
    } finally { if (loadSeqRef.current === seq) { bgActiveRef.current = false; setLoading(false); setLoadingMore(false) } }
  }, [run.id, run.timestamp, appendUniqueSheetItems])

  useEffect(() => { void loadRunWallets(false); return () => { loadSeqRef.current += 1; bgActiveRef.current = false } }, [loadRunWallets])
  useEffect(() => { const u1 = subscribeBatchSecrets(() => setSecretTick((t) => t + 1)), u2 = subscribeNamedLists(() => setListsTick((t) => t + 1)); return () => { u1(); u2() } }, [])

  const allMergedWallets = useMemo<RunWalletPublicItem[]>(() => {
    const byAddr = new Map<string, RunWalletPublicItem>(), fallbackOrigin = resolveStorageBackendForSource(run.source)
    for (const s of sheetItems) byAddr.set(s.address.toLowerCase(), s)
    for (const w of wallets) {
      if ((w.runId !== run.id && w.batchId !== run.id) || byAddr.has(w.address.toLowerCase())) continue
      const fam = w.chainFamily ?? 'evm', scoreInfo = computeAddressSpecialnessScore(w.address, fam === 'evm' ? 'evm' : fam)
      const pattern = /^Vanity-([^-]+)(?:-\d+)?$/i.exec(w.label.trim())?.[1] ?? run.patternSummary
      byAddr.set(w.address.toLowerCase(), { id: w.id, walletId: w.id, label: w.label, address: w.address, chain: w.chain, chainFamily: fam, type: w.type === 'key' ? 'key' : 'seed', ...(w.derivationPath ? { derivationPath: w.derivationPath } : {}), runId: run.id, source: w.source ?? run.source, pattern, specialScore: scoreInfo.score, specialTier: scoreInfo.readout, ...(w.balance ? { balance: w.balance } : {}), storageOrigin: w.storageOrigin ?? fallbackOrigin, createdAt: w.createdAt })
    }
    for (const t of trackedAddresses) {
      if ((t.runId !== run.id && t.batchId !== run.id) || byAddr.has(t.address.toLowerCase())) continue
      const fam = t.chainFamily ?? 'evm', scoreInfo = computeAddressSpecialnessScore(t.address, fam === 'evm' ? 'evm' : fam)
      byAddr.set(t.address.toLowerCase(), { id: t.id, walletId: t.id, label: t.label, address: t.address, chain: t.chain, chainFamily: fam, type: 'watch', ...(t.derivationPath ? { derivationPath: t.derivationPath } : {}), runId: run.id, source: run.source, pattern: run.patternSummary, specialScore: scoreInfo.score, specialTier: scoreInfo.readout, ...(t.balance ? { balance: t.balance } : {}), storageOrigin: t.storageOrigin ?? fallbackOrigin, createdAt: t.createdAt })
    }
    return Array.from(byAddr.values())
  }, [sheetItems, wallets, trackedAddresses, run.id, run.patternSummary, run.source])

  const loadedWallets = useMemo(() => allMergedWallets.slice(0, visibleLimit), [allMergedWallets, visibleLimit])
  const totalAvailableCount = Math.max(allMergedWallets.length, sheetTotal), hasMorePages = loadedWallets.length < totalAvailableCount || sheetHasMore

  const loadNextPage = useCallback(async (): Promise<void> => {
    const nextLimit = visibleLimit + RUN_WALLETS_PAGE_LIMIT
    setVisibleLimit(nextLimit)
    if (sheetItems.length >= nextLimit || bgActiveRef.current || (!sheetHasMore && sheetItems.length >= sheetTotal) || loadingMore) return
    setLoadingMore(true)
    try {
      const nextPage = await sheetListByRun({ runId: run.id, date: run.timestamp, offset: sheetOffsetRef.current, limit: RUN_WALLETS_PAGE_LIMIT, forceRefresh: false })
      appendUniqueSheetItems(nextPage.items, false); sheetOffsetRef.current += nextPage.items.length
      const nextTotal = Math.max(sheetTotal, nextPage.total, sheetOffsetRef.current)
      setSheetTotal(nextTotal); setSheetHasMore(sheetOffsetRef.current < nextTotal && (!nextPage.complete || nextPage.items.length >= RUN_WALLETS_PAGE_LIMIT))
    } finally { setLoadingMore(false) }
  }, [visibleLimit, sheetItems.length, sheetHasMore, sheetTotal, loadingMore, run.id, run.timestamp, appendUniqueSheetItems])

  useEffect(() => {
    if (loadedWallets.length === 0) return
    const targets: BatchWalletLookupTarget[] = loadedWallets.map((w) => ({ walletId: w.walletId, address: w.address, storageOrigin: w.storageOrigin }))
    void fetchBatchSecretsPaged({ targets, skipInFlight: true })
  }, [loadedWallets])

  const rowKeyFor = useCallback((item: RunWalletPublicItem): string => `${normalizeChainSlug(item.chain, item.chainFamily, item.address)}:${item.address.toLowerCase()}`, [])

  const resolvedBalances = useMemo(() => {
    const next: Record<string, RowBalanceState> = { ...balances }
    for (const item of loadedWallets) {
      const rk = rowKeyFor(item), cleanChain = normalizeChainSlug(item.chain, item.chainFamily, item.address)
      if (!next[rk]) {
        const cached = getCachedWalletBalance(cleanChain, item.address)
        if (cached) next[rk] = { eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc, status: 'OK', errorTooltip: cached.entry.endpointUsed ?? 'Cached (60s TTL)', updatedAt: cached.entry.updatedAt, isStale: !cached.isFresh, endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber, nonce: cached.entry.nonce ?? null, hasCode: cached.entry.hasCode ?? false, txCount: cached.entry.txCount ?? null, activityState: cached.entry.activityState }
        else if (item.balance) next[rk] = persistedSnapshotToRowBalance(item.balance, cleanChain)
      }
    }
    return next
  }, [loadedWallets, balances, rowKeyFor])

  const checkSingleRunWallet = useCallback(async (item: RunWalletPublicItem, bypassCache: boolean): Promise<void> => {
    const checkChain = normalizeChainSlug(item.chain, item.chainFamily, item.address), rk = rowKeyFor(item)
    setBalances((prev) => ({ ...prev, [rk]: { eth: prev[rk]?.eth ?? null, usdt: prev[rk]?.usdt ?? null, usdc: prev[rk]?.usdc ?? null, status: prev[rk]?.status ?? 'Not checked', isRefreshing: true, errorTooltip: 'Checking via hardened RPC queue...', updatedAt: prev[rk]?.updatedAt ?? null, isStale: Boolean(prev[rk]?.eth), endpointUsed: prev[rk]?.endpointUsed ?? null, blockNumber: prev[rk]?.blockNumber ?? null } }))
    const rawState = await fetchAddressBalanceQueued({ address: item.address, chain: checkChain, customChains, tokens, rpcUrls, prevBalance: resolvedBalances[rk], bypassCache, includeTokens: false, consumeQuota: true })
    let syncFailed = false
    if (rawState.snapshot) {
      const synced = await updateAddressBalance({ id: item.walletId, chain: checkChain, address: item.address, label: item.label, storageOrigin: resolveRunRowStorageOrigin(item), balance: rawState.snapshot })
      if (!synced) syncFailed = true
      else { updateRunWalletBalanceInCache(run.id, item.walletId, item.address, rawState.snapshot); setSheetItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, balance: rawState.snapshot } : p))) }
    }
    setBalances((prev) => ({ ...prev, [rk]: syncFailed ? { ...rawState, syncFailed: true } : rawState })); setRemainingChecks(getHourlyChecksRemaining())
  }, [customChains, tokens, rpcUrls, resolvedBalances, rowKeyFor, updateAddressBalance, run.id])

  const handleCheckRow = useCallback(async (item: RunWalletPublicItem): Promise<void> => {
    const checkChain = normalizeChainSlug(item.chain, item.chainFamily, item.address)
    if (isAddressCheckInFlight(checkChain, item.address)) return
    if (getHourlyChecksRemaining() <= 0) { setStatusNote('Hourly cap reached (60/60 checks used).'); return }
    await checkSingleRunWallet(item, true)
  }, [checkSingleRunWallet])

  const handleCheckSelected = useCallback(async (): Promise<void> => {
    if (isCheckingBatch) return
    const picked = allMergedWallets.filter((w) => selectedIds.has(w.id)).slice(0, MAX_RUN_WALLETS_CHECK_PER_CLICK)
    if (picked.length === 0) return
    const rem = getHourlyChecksRemaining()
    if (rem <= 0) { setStatusNote('Hourly cap reached (60/60 checks used).'); return }
    setIsCheckingBatch(true)
    try {
      const batch = picked.slice(0, rem)
      await Promise.all(batch.map((item) => checkSingleRunWallet(item, false)))
      setStatusNote(`Checked ${batch.length} wallet(s)`); window.setTimeout(() => setStatusNote(null), 2500)
    } finally { setIsCheckingBatch(false) }
  }, [isCheckingBatch, allMergedWallets, selectedIds, checkSingleRunWallet])

  const allSelected = loadedWallets.length > 0 && loadedWallets.every((w) => selectedIds.has(w.id))
  const toggleSelectAll = useCallback((): void => setSelectedIds((prev) => { if (allSelected) return new Set(); const n = new Set(prev); for (const w of loadedWallets) n.add(w.id); return n }), [allSelected, loadedWallets])
  const toggleSelectRow = useCallback((id: string): void => setSelectedIds((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n }), [])

  const handleAddSelectedToList = useCallback(async (): Promise<void> => {
    const chosen = allMergedWallets.filter((w) => selectedIds.has(w.id))
    if (chosen.length === 0) return
    const res = await assignAddressesToNamedList({ listId: targetListId, items: chosen.map((w) => ({ id: w.walletId, address: w.address, chain: w.chain, chainFamily: w.chainFamily, label: w.label })) })
    setSelectedIds(new Set()); setListsTick((t) => t + 1)
    setAddedNotice(`Added ${res.updatedCount} to ${lists.find((l) => l.id === targetListId)?.name ?? targetListId} (moved to Mine)`)
    window.setTimeout(() => setAddedNotice(null), 2500)
  }, [allMergedWallets, selectedIds, targetListId, lists])

  return {
    loadedWallets, totalAvailableCount, hasMorePages, loading, loadingMore, isCheckingBatch, remainingChecks,
    secretTick, lists, targetListId, selectedIds, allSelected, addedNotice, statusNote, customChains,
    resolvedBalances, rowKeyFor, setTargetListId, toggleSelectAll, toggleSelectRow,
    loadRunWallets, loadNextPage, handleAddSelectedToList, handleCheckRow, handleCheckSelected,
  }
}
