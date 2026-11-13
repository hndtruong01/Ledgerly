// components/vault/batch-generator-results.tsx — Virtualized Wordlist results table with registry chains, per-row chain selector, address-type filter, and Check all chains popover
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react'
import { SortableColumnHeader, useSortableTable, type SortableColumnDef } from '@/components/ui/sortable-table'
import { BatchResultRow } from '@/components/vault/batch-generator-row'
import { BatchGeneratorToolbar, MAX_GENERATE_CHECK_PER_CLICK, type BatchExportAction } from '@/components/vault/batch-generator-toolbar'
import { BulkSaveProgressBar } from '@/components/vault/bulk-save-progress-bar'
import { CheckAllChainsPopover } from '@/components/vault/check-all-chains-popover'
import { fetchAddressBalanceQueued, hasPositiveBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
import { classifyBatch, matchesAddressTypeFilter, subscribeAddressTypes, type AddressTypeFilterOption } from '@/lib/address-type'
import { downloadBatchCsv, downloadBatchTxt, filterBatchItemsByAddress, formatBatchClipboardText } from '@/lib/batch-export'
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { createBatchId, formatCanonicalWalletLabel } from '@/lib/batch-registry'
import type { BitcoinAddressType } from '@/lib/btc'
import type { BulkSaveProgress } from '@/lib/bulk-sync-client'
import { getChainRegistryEntry, getEvmRegistryChains, normalizeChainSlug } from '@/lib/chains/registry'
import { getCachedWalletBalance, getHourlyChecksRemaining, isAddressCheckInFlight } from '@/lib/rpc'
import { parseSortParam, serializeSortParam } from '@/lib/sortable-table'
import { selectCustomChains, selectRpcUrls, selectTokens, useWalletStore } from '@/store/wallets'
import { saveWordlistWallets } from '@/store/wordlist-save'
import type { ChainFamily } from '@/types/wallet'

const IDLE_AUTO_CLEAR_MS = 5 * 60 * 1000, PAGE_SIZE = 50
type WordlistSortCol = 'index' | 'address' | 'balance' | 'secret'
const WORDLIST_SORT_COLS: readonly WordlistSortCol[] = ['index', 'address', 'balance', 'secret']

export interface BatchGeneratorResultsProps {
  items: GeneratedWalletResult[]; chainFamily?: ChainFamily; addressType?: BitcoinAddressType
  totalGeneratedCount?: number; isGeneratorRunning?: boolean; labelPrefix?: string; batchId?: string; runId?: string
  sortParam?: string; onSortParamChange?: (next: string) => void
  onPinnedIndicesChange?: (pinned: ReadonlySet<number>) => void; onItemsSaved?: (indices: number[]) => void; onDeleteItem?: (index: number) => void; onClear: () => void
}

export const BatchGeneratorResults = ({
  items, chainFamily = 'evm', addressType = 'p2wpkh', totalGeneratedCount = 0, isGeneratorRunning = false, labelPrefix = 'Batch-Wallet-', batchId, runId, sortParam, onSortParamChange, onPinnedIndicesChange, onItemsSaved, onDeleteItem, onClear,
}: BatchGeneratorResultsProps): React.ReactElement => {
  const isUnlocked = useWalletStore((state) => state.isUnlocked), storedWallets = useWalletStore((state) => state.wallets)
  const customChains = useWalletStore(selectCustomChains), tokens = useWalletStore(selectTokens), rpcUrls = useWalletStore(selectRpcUrls)

  const [fallbackBatchId] = useState<string>(() => createBatchId()), resolvedBatchId = batchId || fallbackBatchId
  const [selectedChain, setSelectedChain] = useState<string>('ethereum'), [showBalance, setShowBalance] = useState<boolean>(false), [includeTokens, setIncludeTokens] = useState<boolean>(false)
  const [searchQuery, setSearchQuery] = useState<string>(''), [typeFilter, setTypeFilter] = useState<AddressTypeFilterOption>('all'), [typeTick, setTypeTick] = useState<number>(0)
  const [pendingExportAction, setPendingExportAction] = useState<BatchExportAction | null>(null)
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set()), [deletedIndices, setDeletedIndices] = useState<Set<number>>(new Set()), [savedIndices, setSavedIndices] = useState<Set<number>>(new Set()), [failedIndices, setFailedIndices] = useState<Set<number>>(new Set())
  const [revealedIndex, setRevealedIndex] = useState<number | null>(null), [copiedId, setCopiedId] = useState<number | 'all' | null>(null)
  const [checkAllItem, setCheckAllItem] = useState<GeneratedWalletResult | null>(null), [toastState, setToastState] = useState<{ text: string; isError?: boolean } | null>(null)
  const [currentPage, setCurrentPage] = useState<number>(1), [balances, setBalances] = useState<Record<string, RowBalanceState>>({})
  const [isCheckingBalances, setIsCheckingBalances] = useState<boolean>(false), [isCheckingTypes, setIsCheckingTypes] = useState<boolean>(false)
  const [hourlyRemaining, setHourlyRemaining] = useState<number>(() => getHourlyChecksRemaining()), [toolbarHeight, setToolbarHeight] = useState<number>(88)
  const [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null)
  const toolbarRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => subscribeAddressTypes(() => setTypeTick((t) => t + 1)), [])

  const effectiveChain = chainFamily === 'evm' ? selectedChain : chainFamily
  const chains = useMemo(() => getEvmRegistryChains(customChains), [customChains]), chainMeta = useMemo(() => getChainRegistryEntry(effectiveChain, customChains), [effectiveChain, customChains])
  const effectiveSymbol = chainMeta.symbol, effectiveChainName = chainMeta.name
  const visibleItems = useMemo(() => items.filter((i) => !deletedIndices.has(i.index)), [items, deletedIndices])
  const rowKeyFor = useCallback((address: string, chainKey: string = effectiveChain): string => `${chainKey.toLowerCase()}:${address.toLowerCase()}`, [effectiveChain])
  const showToast = useCallback((text: string, isError: boolean = false): void => setToastState({ text, isError }), [])

  const storedAddressSet = useMemo(() => {
    const chainNorm = effectiveChain.toLowerCase()
    return new Set(storedWallets.filter((w) => w.chain.toLowerCase() === chainNorm || (w.chainFamily && w.chainFamily === chainFamily)).map((w) => w.address.toLowerCase()))
  }, [storedWallets, effectiveChain, chainFamily])

  const isRowSaved = useCallback((item: GeneratedWalletResult): boolean => item.syncStatus === 'Saved' || savedIndices.has(item.index) || storedAddressSet.has(item.address.toLowerCase()), [savedIndices, storedAddressSet])
  const isRowFailed = useCallback((item: GeneratedWalletResult): boolean => !isRowSaved(item) && (item.syncStatus === 'Not saved, retry' || item.syncStatus === 'Local only' || failedIndices.has(item.index)), [isRowSaved, failedIndices])
  const failedRows = useMemo(() => visibleItems.filter(isRowFailed), [visibleItems, isRowFailed])

  useEffect(() => { onPinnedIndicesChange?.(selectedIndices) }, [selectedIndices, onPinnedIndicesChange])
  useEffect(() => { if (selectedIndices.size > 0) setPendingExportAction(null) }, [selectedIndices.size])
  useEffect(() => { if (!toastState) return; const timer = setTimeout(() => setToastState(null), 3000); return () => clearTimeout(timer) }, [toastState])

  useEffect(() => {
    const el = toolbarRef.current; if (!el) return
    const updateHeight = (): void => { const h = Math.ceil(el.getBoundingClientRect().height); if (h > 0) setToolbarHeight(h) }
    updateHeight(); if (typeof ResizeObserver === 'undefined') return
    const obs = new ResizeObserver(() => updateHeight()); obs.observe(el); return () => obs.disconnect()
  }, [visibleItems.length, revealedIndex, showBalance, pendingExportAction])

  useEffect(() => {
    if (visibleItems.length === 0) return
    let timer = setTimeout(() => onClear(), IDLE_AUTO_CLEAR_MS)
    const resetTimer = (): void => { clearTimeout(timer); timer = setTimeout(() => onClear(), IDLE_AUTO_CLEAR_MS) }
    const events: Array<keyof WindowEventMap> = ['mousemove', 'mousedown', 'keydown', 'touchstart']
    for (const ev of events) window.addEventListener(ev, resetTimer, { passive: true })
    return () => { clearTimeout(timer); for (const ev of events) window.removeEventListener(ev, resetTimer) }
  }, [visibleItems.length, onClear])

  useEffect(() => {
    const onVis = (): void => { if (document.visibilityState === 'hidden') setRevealedIndex(null) }
    document.addEventListener('visibilitychange', onVis); return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  const resolvedBalances = useMemo(() => {
    const next: Record<string, RowBalanceState> = { ...balances }
    for (const item of visibleItems) {
      const rk = rowKeyFor(item.address), cached = !next[rk] ? getCachedWalletBalance(effectiveChain, item.address) : null
      if (cached) next[rk] = { eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc, status: 'OK', errorTooltip: cached.entry.endpointUsed ?? 'Cached (60s TTL)', updatedAt: cached.entry.updatedAt, isStale: !cached.isFresh, endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber }
    }
    return next
  }, [visibleItems, balances, effectiveChain, rowKeyFor])

  const filteredItems = useMemo(() => {
    void typeTick; const byAddr = filterBatchItemsByAddress(visibleItems, searchQuery)
    return typeFilter === 'all' ? byAddr : byAddr.filter((item) => matchesAddressTypeFilter(item.address, effectiveChain, typeFilter))
  }, [visibleItems, searchQuery, typeFilter, effectiveChain, typeTick])

  const priorityPinnedItems = useMemo(() => [...filteredItems].sort((a, b) => {
    const aMatched = a.matchedTarget ? 1 : 0, bMatched = b.matchedTarget ? 1 : 0
    if (aMatched !== bMatched) return bMatched - aMatched
    const aFunded = hasPositiveBalance(resolvedBalances[rowKeyFor(a.address)]) ? 1 : 0, bFunded = hasPositiveBalance(resolvedBalances[rowKeyFor(b.address)]) ? 1 : 0
    return aFunded !== bFunded ? bFunded - aFunded : a.index - b.index
  }), [filteredItems, resolvedBalances, rowKeyFor])

  const wordlistColumns = useMemo<ReadonlyArray<SortableColumnDef<GeneratedWalletResult, WordlistSortCol>>>(() => [
    { key: 'index', kind: 'number', defaultDirection: 'asc', getValue: (i) => i.index },
    { key: 'address', kind: 'address', defaultDirection: 'asc', getValue: (i) => i.address },
    { key: 'balance', kind: 'number', defaultDirection: 'desc', getValue: (i) => resolvedBalances[rowKeyFor(i.address)]?.eth ?? '0' },
    { key: 'secret', kind: 'string', defaultDirection: 'asc', getValue: (i) => i.secretType },
  ], [resolvedBalances, rowKeyFor])

  const externalSort = useMemo(() => sortParam ? parseSortParam(sortParam, WORDLIST_SORT_COLS, { column: 'index', direction: 'asc' }) : undefined, [sortParam])
  const { sortedRows: tableSortedItems, sort: activeSort, toggleSort } = useSortableTable({
    rows: priorityPinnedItems, columns: wordlistColumns, defaultSort: { column: 'index', direction: 'asc' }, externalSort,
    onSortChange: (next) => { onSortParamChange?.(serializeSortParam(next)); setCurrentPage(1) }, tieBreaker: (a, b) => a.index - b.index,
  })
  const sortedItems = activeSort.column === 'index' && activeSort.direction === 'asc' ? priorityPinnedItems : tableSortedItems

  const totalPages = Math.max(1, Math.ceil(sortedItems.length / PAGE_SIZE)), safePage = Math.min(currentPage, totalPages)
  const pageItems = useMemo(() => sortedItems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [sortedItems, safePage])
  const allPageSelected = pageItems.length > 0 && pageItems.every((i) => selectedIndices.has(i.index))
  const savedRowCount = useMemo(() => visibleItems.filter((i) => isRowSaved(i)).length, [visibleItems, isRowSaved])
  const unsavedSelectedCount = useMemo(() => visibleItems.filter((i) => selectedIndices.has(i.index) && !isRowSaved(i)).length, [visibleItems, selectedIndices, isRowSaved])

  const toggleSelectPage = (): void => setSelectedIndices((prev) => { const n = new Set(prev); for (const item of pageItems) { if (allPageSelected) n.delete(item.index); else n.add(item.index) }; return n })
  const toggleRowSelect = useCallback((index: number): void => { setSelectedIndices((prev) => { const n = new Set(prev); if (n.has(index)) n.delete(index); else n.add(index); return n }) }, [])
  const handleSelectFirstN = useCallback((n: number): void => setSelectedIndices(new Set(sortedItems.slice(0, n).map((i) => i.index))), [sortedItems])
  const handleSelectVisible = useCallback((): void => setSelectedIndices((prev) => { const n = new Set(prev); for (const item of sortedItems) n.add(item.index); return n }), [sortedItems])
  const handleInvertSelection = useCallback((): void => setSelectedIndices((prev) => { const n = new Set(prev); for (const item of sortedItems) { if (n.has(item.index)) n.delete(item.index); else n.add(item.index) }; return n }), [sortedItems])

  const checkSingleAddress = useCallback(async (item: GeneratedWalletResult, bypassCache: boolean = false, targetChain?: string): Promise<void> => {
    const checkChain = normalizeChainSlug(targetChain ?? effectiveChain, item.chainFamily ?? chainFamily, item.address), rk = rowKeyFor(item.address, checkChain)
    setBalances((prev) => ({ ...prev, [rk]: { eth: prev[rk]?.eth ?? null, usdt: prev[rk]?.usdt ?? null, usdc: prev[rk]?.usdc ?? null, status: prev[rk]?.status ?? 'Not checked', isRefreshing: true, errorTooltip: 'Checking public address via hardened queue...', updatedAt: prev[rk]?.updatedAt ?? null, isStale: Boolean(prev[rk]?.eth), endpointUsed: prev[rk]?.endpointUsed ?? null, blockNumber: prev[rk]?.blockNumber ?? null } }))
    const res = await fetchAddressBalanceQueued({ address: item.address, chain: checkChain, customChains, tokens, rpcUrls, prevBalance: resolvedBalances[rk], bypassCache, includeTokens: (item.chainFamily ?? chainFamily) === 'evm' && includeTokens, consumeQuota: true })
    setBalances((prev) => ({ ...prev, [rk]: res })); setHourlyRemaining(getHourlyChecksRemaining())
  }, [effectiveChain, chainFamily, customChains, tokens, rpcUrls, resolvedBalances, rowKeyFor, includeTokens])

  const handleCheckRow = useCallback(async (item: GeneratedWalletResult, targetChain?: string): Promise<void> => {
    const checkChain = normalizeChainSlug(targetChain ?? effectiveChain, item.chainFamily ?? chainFamily, item.address)
    if (isGeneratorRunning || isAddressCheckInFlight(checkChain, item.address)) return
    if (getHourlyChecksRemaining() <= 0) { showToast('Hourly limit of 60 balance checks reached', true); return }
    setShowBalance(true); await checkSingleAddress(item, true, checkChain)
  }, [isGeneratorRunning, effectiveChain, chainFamily, checkSingleAddress, showToast])

  const handleCheckSelectedBalances = async (): Promise<void> => {
    if (isGeneratorRunning || isCheckingBalances) return
    const ticked = visibleItems.filter((i) => selectedIndices.has(i.index)).slice(0, MAX_GENERATE_CHECK_PER_CLICK); if (ticked.length === 0) return
    const rem = getHourlyChecksRemaining(); if (rem <= 0) { showToast('Hourly limit of 60 balance checks reached', true); return }
    const batch = ticked.slice(0, rem); setIsCheckingBalances(true); setShowBalance(true)
    try { await Promise.all(batch.map((item) => checkSingleAddress(item, false, effectiveChain))); setHourlyRemaining(getHourlyChecksRemaining()); showToast(`Checked ${batch.length} address(es) on ${effectiveChainName}`) } finally { setIsCheckingBalances(false) }
  }

  const handleCheckPageTypes = async (): Promise<void> => {
    if (isCheckingTypes || pageItems.length === 0) return
    setIsCheckingTypes(true); try { await classifyBatch(pageItems.map((i) => i.address), effectiveChain, { max: 50, userRpcMap: rpcUrls }) } finally { setIsCheckingTypes(false) }
  }

  const persistRowsBulkToVault = useCallback(async (rows: GeneratedWalletResult[]): Promise<{ savedNow: number; skipped: number; failedCount: number }> => {
    const res = await saveWordlistWallets({ items: rows, trigger: 'manual', getAutoSaveToggle: () => true, chainFamily, selectedEvmChain: selectedChain, addressType, labelPrefix, batchId: resolvedBatchId, ...(runId ? { runId } : {}), isAlreadySaved: isRowSaved, getBalanceSnapshot: (item) => resolvedBalances[rowKeyFor(item.address)]?.snapshot ?? null, onBulkProgress: setBulkProgress })
    if (res.savedIndices.length > 0) { setSavedIndices((prev) => { const n = new Set(prev); for (const idx of res.savedIndices) n.add(idx); return n }); setFailedIndices((prev) => { const n = new Set(prev); for (const idx of res.savedIndices) n.delete(idx); return n }); onItemsSaved?.(res.savedIndices) }
    if (res.failedIndices.length > 0) setFailedIndices((prev) => { const n = new Set(prev); for (const idx of res.failedIndices) n.add(idx); return n })
    return { savedNow: res.savedNow, skipped: res.skipped, failedCount: res.failedIndices.length }
  }, [isRowSaved, labelPrefix, resolvedBatchId, runId, chainFamily, addressType, selectedChain, resolvedBalances, rowKeyFor, onItemsSaved])

  const handleSaveSingleWallet = useCallback(async (item: GeneratedWalletResult): Promise<void> => {
    try { const { savedNow, failedCount } = await persistRowsBulkToVault([item]); showToast(failedCount > 0 ? 'Not saved, retry — Key stays in memory only' : savedNow > 0 ? `Saved ${formatCanonicalWalletLabel(labelPrefix, resolvedBatchId, item.index)} to Wallets` : `Wallet #${item.index} is already saved`, failedCount > 0) }
    catch (err: unknown) { setFailedIndices((p) => new Set(p).add(item.index)); showToast(err instanceof Error ? err.message : 'Not saved, retry', true) }
  }, [persistRowsBulkToVault, showToast, labelPrefix, resolvedBatchId])

  const handleSaveSelected = async (): Promise<void> => {
    const selected = visibleItems.filter((i) => selectedIndices.has(i.index)); if (selected.length === 0) return
    try { const { savedNow, skipped, failedCount } = await persistRowsBulkToVault(selected); showToast(failedCount > 0 ? `Not saved, retry (${failedCount} failed) — Keys stay in memory only` : savedNow > 0 ? `Saved ${savedNow} wallet(s) in chunks to batch ${resolvedBatchId}${skipped > 0 ? ` (${skipped} already saved skipped)` : ''}` : 'Selected wallet(s) already saved — skipped', failedCount > 0) }
    catch (err: unknown) { showToast(err instanceof Error ? err.message : 'Not saved, retry', true) }
  }

  const executeExport = useCallback((action: BatchExportAction, rowsToExport: GeneratedWalletResult[]): void => {
    if (rowsToExport.length === 0) return
    if (action === 'csv') { downloadBatchCsv(rowsToExport); showToast(`Exported ${rowsToExport.length} wallet(s) to CSV`) }
    else if (action === 'txt') { downloadBatchTxt(rowsToExport); showToast(`Exported ${rowsToExport.length} wallet(s) to TXT`) }
    else { void navigator.clipboard.writeText(formatBatchClipboardText(rowsToExport)); setCopiedId('all'); showToast(`Copied ${rowsToExport.length} wallet(s)`); setTimeout(() => setCopiedId(null), 2000) }
    setPendingExportAction(null)
  }, [showToast])

  const handleRequestExport = useCallback((action: BatchExportAction): void => {
    const ticked = visibleItems.filter((i) => selectedIndices.has(i.index)); if (ticked.length > 0) executeExport(action, ticked); else setPendingExportAction(action)
  }, [visibleItems, selectedIndices, executeExport])

  const handleDeleteRow = useCallback((index: number): void => {
    setRevealedIndex((prev) => (prev === index ? null : prev)); setSelectedIndices((prev) => { const n = new Set(prev); n.delete(index); return n }); setDeletedIndices((prev) => new Set(prev).add(index)); onDeleteItem?.(index); showToast(`Deleted row #${index}`)
  }, [onDeleteItem, showToast])

  if (visibleItems.length === 0) {
    return (
      <div className="mt-4 rounded-lg border border-dashed border-slate-800 bg-slate-950/50 p-6 text-center">
        <Sparkles className="w-5 h-5 text-sky-400/80 mx-auto mb-2" /><p className="text-xs font-semibold text-slate-200">No batch wallets generated yet</p>
        <p className="mt-1 text-xs text-slate-400 max-w-md mx-auto">Select your chain family (EVM, Bitcoin, Solana, or Tron), secret type, and run mode above, then click <span className="text-sky-400 font-medium">Start</span>.</p>
      </div>
    )
  }

  const stickyHeaderStyle = { top: `calc(3.5rem + ${toolbarHeight}px)` }

  return (
    <div className="space-y-3 pt-4 border-t border-slate-800 relative w-full max-w-full">
      <BulkSaveProgressBar progress={bulkProgress} label="Wordlist Bulk Save" />
      {failedRows.length > 0 && (
        <div role="alert" className="px-3.5 py-2.5 rounded-lg border border-rose-700/60 bg-rose-950/40 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
          <span><strong className="font-semibold text-rose-300">Not saved, retry ({failedRows.length}):</strong> Key is kept in memory only — closing this tab loses unsaved keys.</span>
          <button type="button" onClick={() => void persistRowsBulkToVault(failedRows)} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-rose-500/60 bg-rose-900/60 text-rose-100 hover:bg-rose-800/80 font-mono font-semibold cursor-pointer">Retry ({failedRows.length})</button>
        </div>
      )}
      {checkAllItem && <CheckAllChainsPopover address={checkAllItem.address} label={`Batch #${checkAllItem.index}`} onClose={() => setCheckAllItem(null)} onCompleted={() => setHourlyRemaining(getHourlyChecksRemaining())} />}
      {toastState && (
        <div role="status" aria-live="polite" className={`fixed bottom-4 right-4 z-50 inline-flex items-center gap-2 rounded-md border bg-slate-950 px-3.5 py-2 text-xs font-medium shadow-lg ${toastState.isError ? 'border-rose-500/60 text-rose-300' : 'border-emerald-500/40 text-emerald-300'}`}>
          {toastState.isError ? <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" /> : <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}<span>{toastState.text}</span>
        </div>
      )}
      <div className="w-full max-w-full overflow-hidden border border-slate-800 rounded-lg bg-slate-950">
        <BatchGeneratorToolbar
          toolbarRef={toolbarRef} chainFamily={chainFamily} addressType={addressType} totalCount={visibleItems.length} totalGeneratedCount={totalGeneratedCount} filteredCount={sortedItems.length}
          selectedCount={selectedIndices.size} unsavedSelectedCount={unsavedSelectedCount} savedRowCount={savedRowCount} showBalance={showBalance} searchQuery={searchQuery} selectedChain={selectedChain} chains={chains}
          includeTokens={includeTokens} hasActiveReveal={revealedIndex !== null} copiedId={copiedId} isUnlocked={isUnlocked} isGeneratorRunning={isGeneratorRunning}
          isCheckingBalances={isCheckingBalances} hourlyRemaining={hourlyRemaining} pendingExportAction={pendingExportAction}
          typeFilter={typeFilter} isCheckingTypes={isCheckingTypes} onChangeTypeFilter={(f) => { setTypeFilter(f); setCurrentPage(1) }} onCheckPageTypes={() => void handleCheckPageTypes()}
          onToggleShowBalance={setShowBalance} onChangeSearchQuery={(q) => { setSearchQuery(q); setCurrentPage(1) }}
          onSelectFirstN={handleSelectFirstN} onSelectVisible={handleSelectVisible} onClearSelection={() => setSelectedIndices(new Set())} onInvertSelection={handleInvertSelection}
          onSelectChain={(c) => { setSelectedChain(c); setRevealedIndex(null) }} onToggleIncludeTokens={setIncludeTokens}
          onCheckSelectedBalances={() => void handleCheckSelectedBalances()} onHideActiveReveal={() => setRevealedIndex(null)}
          onRequestExport={handleRequestExport} onConfirmExportAll={() => { if (pendingExportAction) executeExport(pendingExportAction, sortedItems) }} onCancelExportAll={() => setPendingExportAction(null)}
          onSaveSelected={() => void handleSaveSelected()}
          onClear={() => { setBalances({}); setSelectedIndices(new Set()); setDeletedIndices(new Set()); setSavedIndices(new Set()); setFailedIndices(new Set()); setPendingExportAction(null); setRevealedIndex(null); onClear() }}
        />
        <div className="w-full max-w-full overflow-x-auto">
          <table className="w-full min-w-[540px] md:min-w-0 table-auto text-left text-xs font-mono border-collapse">
            <thead style={stickyHeaderStyle} className="sticky z-10 bg-slate-950 text-slate-400 border-b border-slate-700">
              <tr>
                <th style={stickyHeaderStyle} className="sticky z-10 bg-slate-950 py-2.5 px-1.5 sm:px-2.5 w-7 sm:w-9"><input type="checkbox" aria-label="Tick rows on this page" checked={allPageSelected} onChange={toggleSelectPage} title="Select rows on this page" className="rounded border-slate-700 bg-slate-900 text-sky-500 cursor-pointer" /></th>
                <SortableColumnHeader style={stickyHeaderStyle} column="index" label="#" activeSort={activeSort} onToggleSort={toggleSort} className="sticky z-10 bg-slate-950 py-2.5 px-1 sm:px-2 w-10 sm:w-14" />
                <SortableColumnHeader style={stickyHeaderStyle} column="address" label="Address & Format" activeSort={activeSort} onToggleSort={toggleSort} className="sticky z-10 bg-slate-950 py-2.5 px-1.5 sm:px-2.5" />
                {showBalance && <SortableColumnHeader style={stickyHeaderStyle} column="balance" label={`Balance (${effectiveSymbol})`} activeSort={activeSort} onToggleSort={toggleSort} className="sticky z-10 bg-slate-950 py-2.5 px-1.5 sm:px-2.5" />}
                <SortableColumnHeader style={stickyHeaderStyle} column="secret" label="Secret" activeSort={activeSort} onToggleSort={toggleSort} className="sticky z-10 bg-slate-950 py-2.5 px-1.5 sm:px-2.5" />
                <th style={stickyHeaderStyle} className="sticky z-10 bg-slate-950 py-2.5 px-1.5 sm:px-2.5 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 bg-slate-900/40">
              {pageItems.map((item) => (
                <BatchResultRow
                  key={item.index} item={item} chainFamily={item.chainFamily ?? chainFamily} addressType={item.addressType ?? addressType}
                  defaultChain={effectiveChain} evmChains={chains} chainSymbol={effectiveSymbol} balance={resolvedBalances[rowKeyFor(item.address)]} chainBalancesMap={resolvedBalances} showBalance={showBalance}
                  isSelected={selectedIndices.has(item.index)} isSaved={isRowSaved(item)} isSaveFailed={isRowFailed(item)} isRevealed={revealedIndex === item.index} isGeneratorRunning={isGeneratorRunning} hourlyRemaining={hourlyRemaining}
                  onToggleSelect={toggleRowSelect} onToggleReveal={(idx) => setRevealedIndex((prev) => (prev === idx ? null : idx))} onHideReveal={() => setRevealedIndex(null)}
                  onCheckRow={(rowItem, targetChain) => void handleCheckRow(rowItem, targetChain)} onCheckAllChains={(rowItem) => setCheckAllItem(rowItem)}
                  onCopyAddress={(addr, idx) => { void navigator.clipboard.writeText(addr); showToast(`Copied address #${idx}`) }}
                  onCopySeed={(rowItem) => { void navigator.clipboard.writeText(rowItem.phrase); showToast(`Copied secret for #${rowItem.index}`) }}
                  onSaveRow={(rowItem) => void handleSaveSingleWallet(rowItem)} onDeleteRow={handleDeleteRow}
                />
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2.5 border-t border-slate-800 bg-slate-950 rounded-b-lg text-xs">
          <span className="text-slate-400 font-mono tabular-nums">Showing {sortedItems.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, sortedItems.length)} of {sortedItems.length.toLocaleString()}</span>
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Previous page" disabled={safePage <= 1} onClick={() => { setRevealedIndex(null); setCurrentPage((p) => Math.max(1, p - 1)) }} className="p-1 rounded border border-slate-800 bg-slate-900 text-slate-300 disabled:opacity-30 hover:bg-slate-800 cursor-pointer"><ChevronLeft className="w-4 h-4" /></button>
            <span className="font-mono text-slate-300 tabular-nums">Page {safePage} / {totalPages}</span>
            <button type="button" aria-label="Next page" disabled={safePage >= totalPages} onClick={() => { setRevealedIndex(null); setCurrentPage((p) => Math.min(totalPages, p + 1)) }} className="p-1 rounded border border-slate-800 bg-slate-900 text-slate-300 disabled:opacity-30 hover:bg-slate-800 cursor-pointer"><ChevronRight className="w-4 h-4" /></button>
          </div>
        </div>
      </div>
    </div>
  )
}
