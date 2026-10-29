// components/vault/batch-generator-results.tsx — Paginated 25-row Wordlist results table with registry chains, per-row chain selector, and Check all chains popover
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react'
import { BatchResultRow } from '@/components/vault/batch-generator-row'
import { BatchGeneratorToolbar, MAX_GENERATE_CHECK_PER_CLICK, type BatchExportAction } from '@/components/vault/batch-generator-toolbar'
import { BulkSaveProgressBar } from '@/components/vault/bulk-save-progress-bar'
import { CheckAllChainsPopover } from '@/components/vault/check-all-chains-popover'
import { fetchAddressBalanceQueued, hasPositiveBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
import { downloadBatchCsv, downloadBatchTxt, filterBatchItemsByAddress, formatBatchClipboardText } from '@/lib/batch-export'
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { createBatchId, formatCanonicalWalletLabel } from '@/lib/batch-registry'
import { BITCOIN_DEFAULT_PATHS, isValidWif, type BitcoinAddressType } from '@/lib/btc'
import { saveWalletsChunkedBulk, type BulkSaveProgress, type BulkWalletSaveItem } from '@/lib/bulk-sync-client'
import { getChainRegistryEntry, getEvmRegistryChains, normalizeChainSlug } from '@/lib/chains/registry'
import { SOLANA_DEFAULT_PATH } from '@/lib/chains/solana'
import { TRON_DEFAULT_PATH } from '@/lib/chains/tron'
import { getCachedWalletBalance, getHourlyChecksRemaining, isAddressCheckInFlight } from '@/lib/rpc'
import { selectCustomChains, selectRpcUrls, selectTokens, useWalletStore } from '@/store/wallets'
import type { ChainFamily } from '@/types/wallet'

const IDLE_AUTO_CLEAR_MS = 5 * 60 * 1000
const PAGE_SIZE = 25

export interface BatchGeneratorResultsProps {
  items: GeneratedWalletResult[]; chainFamily?: ChainFamily; addressType?: BitcoinAddressType
  totalGeneratedCount?: number; isGeneratorRunning?: boolean; labelPrefix?: string; batchId?: string
  onPinnedIndicesChange?: (pinned: ReadonlySet<number>) => void; onDeleteItem?: (index: number) => void; onClear: () => void
}

export const BatchGeneratorResults = ({
  items, chainFamily = 'evm', addressType = 'p2wpkh', totalGeneratedCount = 0, isGeneratorRunning = false, labelPrefix = 'Batch-Wallet-', batchId, onPinnedIndicesChange, onDeleteItem, onClear,
}: BatchGeneratorResultsProps): React.ReactElement => {
  const addWallet = useWalletStore((state) => state.addWallet), isUnlocked = useWalletStore((state) => state.isUnlocked), storedWallets = useWalletStore((state) => state.wallets)
  const customChains = useWalletStore(selectCustomChains), tokens = useWalletStore(selectTokens), rpcUrls = useWalletStore(selectRpcUrls)

  const [fallbackBatchId] = useState<string>(() => createBatchId())
  const resolvedBatchId = batchId || fallbackBatchId
  const [selectedChain, setSelectedChain] = useState<string>('ethereum'), [showBalance, setShowBalance] = useState<boolean>(false), [includeTokens, setIncludeTokens] = useState<boolean>(false)
  const [searchQuery, setSearchQuery] = useState<string>(''), [pendingExportAction, setPendingExportAction] = useState<BatchExportAction | null>(null)
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set()), [deletedIndices, setDeletedIndices] = useState<Set<number>>(new Set()), [savedIndices, setSavedIndices] = useState<Set<number>>(new Set())
  const [revealedIndex, setRevealedIndex] = useState<number | null>(null), [copiedId, setCopiedId] = useState<number | 'all' | null>(null)
  const [checkAllItem, setCheckAllItem] = useState<GeneratedWalletResult | null>(null)
  const [toastState, setToastState] = useState<{ text: string; isError?: boolean } | null>(null), [currentPage, setCurrentPage] = useState<number>(1)
  const [balances, setBalances] = useState<Record<string, RowBalanceState>>({}), [isCheckingBalances, setIsCheckingBalances] = useState<boolean>(false)
  const [hourlyRemaining, setHourlyRemaining] = useState<number>(() => getHourlyChecksRemaining()), [toolbarHeight, setToolbarHeight] = useState<number>(88)
  const [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null)
  const toolbarRef = useRef<HTMLDivElement | null>(null)

  const effectiveChain = chainFamily === 'evm' ? selectedChain : chainFamily
  const chains = useMemo(() => getEvmRegistryChains(customChains), [customChains])
  const chainMeta = useMemo(() => getChainRegistryEntry(effectiveChain, customChains), [effectiveChain, customChains])
  const effectiveSymbol = chainMeta.symbol
  const effectiveChainName = chainMeta.name
  const visibleItems = useMemo(() => items.filter((i) => !deletedIndices.has(i.index)), [items, deletedIndices])
  const rowKeyFor = useCallback((address: string, chainKey: string = effectiveChain): string => `${chainKey.toLowerCase()}:${address.toLowerCase()}`, [effectiveChain])
  const showToast = useCallback((text: string, isError: boolean = false): void => setToastState({ text, isError }), [])

  const storedAddressSet = useMemo(() => {
    const chainNorm = effectiveChain.toLowerCase()
    return new Set(
      storedWallets
        .filter((w) => w.chain.toLowerCase() === chainNorm || (w.chainFamily && w.chainFamily === chainFamily))
        .map((w) => w.address.toLowerCase()),
    )
  }, [storedWallets, effectiveChain, chainFamily])

  const isRowSaved = useCallback(
    (item: GeneratedWalletResult): boolean =>
      item.syncStatus === 'Saved' || item.syncStatus === 'Local only' || savedIndices.has(item.index) || storedAddressSet.has(item.address.toLowerCase()),
    [savedIndices, storedAddressSet],
  )

  useEffect(() => { onPinnedIndicesChange?.(selectedIndices) }, [selectedIndices, onPinnedIndicesChange])
  useEffect(() => { if (selectedIndices.size > 0) setPendingExportAction(null) }, [selectedIndices.size])
  useEffect(() => {
    if (!toastState) return
    const timer = setTimeout(() => setToastState(null), 3000)
    return () => clearTimeout(timer)
  }, [toastState])

  useEffect(() => {
    const el = toolbarRef.current; if (!el) return
    const updateHeight = (): void => { const h = Math.ceil(el.getBoundingClientRect().height); if (h > 0) setToolbarHeight(h) }
    updateHeight()
    if (typeof ResizeObserver === 'undefined') return
    const obs = new ResizeObserver(() => updateHeight()); obs.observe(el)
    return () => obs.disconnect()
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
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  const resolvedBalances = useMemo(() => {
    const next: Record<string, RowBalanceState> = { ...balances }
    for (const item of visibleItems) {
      const rk = rowKeyFor(item.address), cached = !next[rk] ? getCachedWalletBalance(effectiveChain, item.address) : null
      if (cached) next[rk] = { eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc, status: 'OK', errorTooltip: cached.entry.endpointUsed ?? 'Cached (60s TTL)', updatedAt: cached.entry.updatedAt, isStale: !cached.isFresh, endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber }
    }
    return next
  }, [visibleItems, balances, effectiveChain, rowKeyFor])

  const filteredItems = useMemo(() => filterBatchItemsByAddress(visibleItems, searchQuery), [visibleItems, searchQuery])
  const sortedItems = useMemo(() => [...filteredItems].sort((a, b) => {
    const aMatched = a.matchedTarget ? 1 : 0, bMatched = b.matchedTarget ? 1 : 0
    if (aMatched !== bMatched) return bMatched - aMatched
    const aFunded = hasPositiveBalance(resolvedBalances[rowKeyFor(a.address)]) ? 1 : 0, bFunded = hasPositiveBalance(resolvedBalances[rowKeyFor(b.address)]) ? 1 : 0
    return aFunded !== bFunded ? bFunded - aFunded : a.index - b.index
  }), [filteredItems, resolvedBalances, rowKeyFor])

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
    const checkChain = normalizeChainSlug(targetChain ?? effectiveChain, item.chainFamily ?? chainFamily, item.address)
    const rk = rowKeyFor(item.address, checkChain)
    setBalances((prev) => ({ ...prev, [rk]: { eth: prev[rk]?.eth ?? null, usdt: prev[rk]?.usdt ?? null, usdc: prev[rk]?.usdc ?? null, status: prev[rk]?.status ?? 'Not checked', isRefreshing: true, errorTooltip: 'Checking public address via hardened queue...', updatedAt: prev[rk]?.updatedAt ?? null, isStale: Boolean(prev[rk]?.eth), endpointUsed: prev[rk]?.endpointUsed ?? null, blockNumber: prev[rk]?.blockNumber ?? null } }))
    const res = await fetchAddressBalanceQueued({ address: item.address, chain: checkChain, customChains, tokens, rpcUrls, prevBalance: resolvedBalances[rk], bypassCache, includeTokens: (item.chainFamily ?? chainFamily) === 'evm' && includeTokens, consumeQuota: true })
    setBalances((prev) => ({ ...prev, [rk]: res })); setHourlyRemaining(getHourlyChecksRemaining())
  }, [effectiveChain, chainFamily, customChains, tokens, rpcUrls, resolvedBalances, rowKeyFor, includeTokens])

  const handleCheckRow = useCallback(async (item: GeneratedWalletResult, targetChain?: string): Promise<void> => {
    const checkChain = normalizeChainSlug(targetChain ?? effectiveChain, item.chainFamily ?? chainFamily, item.address)
    if (isGeneratorRunning || isAddressCheckInFlight(checkChain, item.address)) return
    if (getHourlyChecksRemaining() <= 0) { showToast('Hourly limit of 60 balance checks reached', true); return }
    await checkSingleAddress(item, true, checkChain)
  }, [isGeneratorRunning, effectiveChain, chainFamily, checkSingleAddress, showToast])

  const handleCheckSelectedBalances = async (): Promise<void> => {
    if (isGeneratorRunning || isCheckingBalances) return
    const ticked = visibleItems.filter((i) => selectedIndices.has(i.index)).slice(0, MAX_GENERATE_CHECK_PER_CLICK); if (ticked.length === 0) return
    const rem = getHourlyChecksRemaining(); if (rem <= 0) { showToast('Hourly limit of 60 balance checks reached', true); return }
    const batch = ticked.slice(0, rem); setIsCheckingBalances(true); setShowBalance(true)
    try { await Promise.all(batch.map((item) => checkSingleAddress(item, false, effectiveChain))); setHourlyRemaining(getHourlyChecksRemaining()); showToast(`Checked ${batch.length} address(es) on ${effectiveChainName}`) } finally { setIsCheckingBalances(false) }
  }

  const persistRowsBulkToVault = useCallback(async (rows: GeneratedWalletResult[]): Promise<{ savedNow: number; skipped: number }> => {
    const unsaved = rows.filter((item) => !isRowSaved(item))
    const skipped = rows.length - unsaved.length
    if (unsaved.length === 0) return { savedNow: 0, skipped }
    const cleanPrefix = labelPrefix.trim().replace(/[-_\s]+$/, '') || 'Batch-Wallet'
    const bulkItems: BulkWalletSaveItem[] = []
    for (const item of unsaved) {
      const rawSecret = (item.phrase ?? '').trim()
      if (!rawSecret) throw new Error(`Refusing to save #${item.index}: Secret is missing`)
      const canonicalLabel = formatCanonicalWalletLabel(cleanPrefix, resolvedBatchId, item.index)
      const snap = resolvedBalances[rowKeyFor(item.address)]?.snapshot ?? null
      const rowFamily = item.chainFamily ?? chainFamily
      const rowAddrType = rowFamily === 'bitcoin' ? (item.addressType ?? addressType) : undefined
      const isKey = item.secretType === 'private-key'
      const defaultPath = rowFamily === 'bitcoin'
        ? (isKey ? `wif/${rowAddrType ?? 'p2wpkh'}` : BITCOIN_DEFAULT_PATHS[rowAddrType ?? 'p2wpkh'].replace('{index}', '0'))
        : rowFamily === 'solana' ? (isKey ? 'key/ed25519' : SOLANA_DEFAULT_PATH)
        : rowFamily === 'tron' ? (isKey ? 'key/tron-secp256k1' : TRON_DEFAULT_PATH)
        : (isKey ? 'key/secp256k1' : "m/44'/60'/0'/0/0")
      const created = await addWallet({
        label: canonicalLabel, labelPrefix: cleanPrefix, batchId: resolvedBatchId, index: item.index, batchTag: cleanPrefix,
        chain: rowFamily === 'evm' ? selectedChain : rowFamily, chainFamily: rowFamily, ...(rowAddrType ? { addressType: rowAddrType } : {}),
        address: item.address, derivationPath: item.derivationPath ?? defaultPath,
        type: isKey ? 'key' : 'seed',
        ...(isKey ? (rowFamily === 'bitcoin' ? { wif: rawSecret } : { privateKey: rawSecret }) : { seedPhrase: rawSecret }),
        balance: snap, skipRemoteSync: true,
      })
      bulkItems.push({
        id: created.id, label: created.label, chain: created.chain, family: rowFamily, address: created.address,
        batchId: resolvedBatchId, tracked: false, type: isKey ? 'key' : 'seed',
        secretType: isKey ? (rowFamily === 'bitcoin' && isValidWif(rawSecret) ? 'wif' : 'key') : 'seed',
        secret: rawSecret, ...(rowAddrType ? { addressType: rowAddrType } : {}), derivationPath: created.derivationPath,
      })
    }
    setSavedIndices((prev) => { const n = new Set(prev); for (const it of unsaved) n.add(it.index); return n })
    await saveWalletsChunkedBulk(bulkItems, setBulkProgress)
    return { savedNow: unsaved.length, skipped }
  }, [addWallet, isRowSaved, labelPrefix, resolvedBatchId, chainFamily, addressType, selectedChain, resolvedBalances, rowKeyFor])

  const handleSaveSingleWallet = useCallback(async (item: GeneratedWalletResult): Promise<void> => {
    try { const { savedNow } = await persistRowsBulkToVault([item]); showToast(savedNow > 0 ? `Saved ${formatCanonicalWalletLabel(labelPrefix, resolvedBatchId, item.index)} to Wallets` : `Wallet #${item.index} is already saved`) }
    catch (err: unknown) { showToast(err instanceof Error ? err.message : 'Error saving wallet', true) }
  }, [persistRowsBulkToVault, showToast, labelPrefix, resolvedBatchId])

  const handleSaveSelected = async (): Promise<void> => {
    const selected = visibleItems.filter((i) => selectedIndices.has(i.index)); if (selected.length === 0) return
    try {
      const { savedNow, skipped } = await persistRowsBulkToVault(selected)
      showToast(savedNow > 0 ? `Saved ${savedNow} wallet(s) in chunks to batch ${resolvedBatchId}${skipped > 0 ? ` (${skipped} already saved skipped)` : ''}` : 'Selected wallet(s) already saved — skipped')
    } catch (err: unknown) { showToast(err instanceof Error ? err.message : 'Error saving to vault', true) }
  }

  const executeExport = useCallback((action: BatchExportAction, rowsToExport: GeneratedWalletResult[]): void => {
    if (rowsToExport.length === 0) return
    if (action === 'csv') { downloadBatchCsv(rowsToExport); showToast(`Exported ${rowsToExport.length} wallet(s) to CSV`) }
    else if (action === 'txt') { downloadBatchTxt(rowsToExport); showToast(`Exported ${rowsToExport.length} wallet(s) to TXT`) }
    else { void navigator.clipboard.writeText(formatBatchClipboardText(rowsToExport)); setCopiedId('all'); showToast(`Copied ${rowsToExport.length} wallet(s)`); setTimeout(() => setCopiedId(null), 2000) }
    setPendingExportAction(null)
  }, [showToast])

  const handleRequestExport = useCallback((action: BatchExportAction): void => {
    const ticked = visibleItems.filter((i) => selectedIndices.has(i.index))
    if (ticked.length > 0) executeExport(action, ticked); else setPendingExportAction(action)
  }, [visibleItems, selectedIndices, executeExport])

  const handleDeleteRow = useCallback((index: number): void => {
    setRevealedIndex((prev) => (prev === index ? null : prev)); setSelectedIndices((prev) => { const n = new Set(prev); n.delete(index); return n })
    setDeletedIndices((prev) => new Set(prev).add(index)); onDeleteItem?.(index); showToast(`Deleted row #${index}`)
  }, [onDeleteItem, showToast])

  if (visibleItems.length === 0) {
    return (
      <div className="mt-4 rounded-lg border border-dashed border-slate-800 bg-slate-950/50 p-6 text-center">
        <Sparkles className="w-5 h-5 text-sky-400/80 mx-auto mb-2" /><p className="text-xs font-semibold text-slate-200">No batch wallets generated yet</p>
        <p className="mt-1 text-xs text-slate-400 max-w-md mx-auto">Select your chain family (EVM, Bitcoin, Solana, or Tron), secret type, and run mode above, then click <span className="text-sky-400 font-medium">Start</span>.</p>
      </div>
    )
  }

  const stickyHeaderStyle = { top: 'calc(3.5rem + var(--wordlist-toolbar-h, 88px))' }

  return (
    <div style={{ ['--wordlist-toolbar-h' as string]: `${toolbarHeight}px` }} className="space-y-3 pt-4 border-t border-slate-800 relative">
      <BulkSaveProgressBar progress={bulkProgress} label="Wordlist Bulk Save" />
      {checkAllItem && (
        <CheckAllChainsPopover
          address={checkAllItem.address}
          label={`Batch #${checkAllItem.index}`}
          onClose={() => setCheckAllItem(null)}
          onCompleted={() => setHourlyRemaining(getHourlyChecksRemaining())}
        />
      )}
      {toastState && (
        <div role="status" aria-live="polite" className={`fixed bottom-4 right-4 z-50 inline-flex items-center gap-2 rounded-md border bg-slate-950 px-3.5 py-2 text-xs font-medium shadow-lg ${toastState.isError ? 'border-rose-500/60 text-rose-300' : 'border-emerald-500/40 text-emerald-300'}`}>
          {toastState.isError ? <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" /> : <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}<span>{toastState.text}</span>
        </div>
      )}
      <div className="border border-slate-800 rounded-lg bg-slate-950">
        <BatchGeneratorToolbar
          toolbarRef={toolbarRef} chainFamily={chainFamily} addressType={addressType}
          totalCount={visibleItems.length} totalGeneratedCount={totalGeneratedCount} filteredCount={sortedItems.length}
          selectedCount={selectedIndices.size} unsavedSelectedCount={unsavedSelectedCount} savedRowCount={savedRowCount}
          showBalance={showBalance} searchQuery={searchQuery} selectedChain={selectedChain} chains={chains}
          includeTokens={includeTokens} hasActiveReveal={revealedIndex !== null} copiedId={copiedId} isUnlocked={isUnlocked} isGeneratorRunning={isGeneratorRunning}
          isCheckingBalances={isCheckingBalances} hourlyRemaining={hourlyRemaining} pendingExportAction={pendingExportAction}
          onToggleShowBalance={setShowBalance} onChangeSearchQuery={(q) => { setSearchQuery(q); setCurrentPage(1) }}
          onSelectFirstN={handleSelectFirstN} onSelectVisible={handleSelectVisible} onInvertSelection={handleInvertSelection}
          onSelectChain={(c) => { setSelectedChain(c); setRevealedIndex(null) }} onToggleIncludeTokens={setIncludeTokens}
          onCheckSelectedBalances={() => void handleCheckSelectedBalances()} onHideActiveReveal={() => setRevealedIndex(null)}
          onRequestExport={handleRequestExport} onConfirmExportAll={() => { if (pendingExportAction) executeExport(pendingExportAction, sortedItems) }} onCancelExportAll={() => setPendingExportAction(null)}
          onSaveSelected={() => void handleSaveSelected()}
          onClear={() => { setBalances({}); setSelectedIndices(new Set()); setDeletedIndices(new Set()); setSavedIndices(new Set()); setPendingExportAction(null); setRevealedIndex(null); onClear() }}
        />
        <div className="overflow-x-auto">
        <table className="w-full min-w-[540px] table-fixed text-left text-xs font-mono border-collapse">
          <thead style={stickyHeaderStyle} className="sticky z-10 bg-slate-950 text-slate-400 border-b border-slate-700">
            <tr>
              <th style={stickyHeaderStyle} className="sticky z-10 bg-slate-950 py-2.5 px-1.5 sm:px-2.5 w-7 sm:w-9"><input type="checkbox" aria-label="Tick rows on this page" checked={allPageSelected} onChange={toggleSelectPage} title="Select rows on this page" className="rounded border-slate-700 bg-slate-900 text-sky-500 cursor-pointer" /></th>
              <th style={stickyHeaderStyle} className="sticky z-10 bg-slate-950 py-2.5 px-1 sm:px-2 w-10 sm:w-14">#</th>
              <th style={stickyHeaderStyle} className={`sticky z-10 bg-slate-950 py-2.5 px-1.5 sm:px-2.5 ${showBalance ? 'w-[28%] sm:w-[26%]' : 'w-[50%] sm:w-[48%]'}`}>Address &amp; Format</th>
              {showBalance && <th style={stickyHeaderStyle} className="sticky z-10 bg-slate-950 py-2.5 px-1.5 sm:px-2.5 w-[36%] sm:w-[32%]">Balance ({effectiveSymbol})</th>}
              <th style={stickyHeaderStyle} className={`sticky z-10 bg-slate-950 py-2.5 px-1.5 sm:px-2.5 ${showBalance ? 'w-[18%] sm:w-[20%]' : 'w-[28%] sm:w-[30%]'}`}>Secret</th>
              <th style={stickyHeaderStyle} className="sticky z-10 bg-slate-950 py-2.5 px-1.5 sm:px-2.5 w-9 sm:w-12 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80 bg-slate-900/40">
            {pageItems.map((item) => (
              <BatchResultRow
                key={item.index} item={item} chainFamily={item.chainFamily ?? chainFamily} addressType={item.addressType ?? addressType}
                defaultChain={effectiveChain} evmChains={chains} chainSymbol={effectiveSymbol} balance={resolvedBalances[rowKeyFor(item.address)]} chainBalancesMap={resolvedBalances} showBalance={showBalance}
                isSelected={selectedIndices.has(item.index)} isSaved={isRowSaved(item)} isRevealed={revealedIndex === item.index} isGeneratorRunning={isGeneratorRunning} hourlyRemaining={hourlyRemaining}
                onToggleSelect={toggleRowSelect} onToggleReveal={(idx) => setRevealedIndex((prev) => (prev === idx ? null : idx))} onHideReveal={() => setRevealedIndex(null)}
                onCheckRow={(rowItem, targetChain) => void handleCheckRow(rowItem, targetChain)}
                onCheckAllChains={(rowItem) => setCheckAllItem(rowItem)}
                onCopyAddress={(addr, idx) => { void navigator.clipboard.writeText(addr); showToast(`Copied address #${idx}`) }}
                onCopySeed={(rowItem) => { void navigator.clipboard.writeText(rowItem.phrase); showToast(`Copied secret for #${rowItem.index}`) }}
                onSaveRow={(rowItem) => void handleSaveSingleWallet(rowItem)} onDeleteRow={handleDeleteRow}
              />
            ))}
          </tbody>
        </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2.5 border-t border-slate-800 bg-slate-950 rounded-b-lg text-xs">
          <span className="text-slate-400 font-mono tabular-nums">Showing {sortedItems.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, sortedItems.length)} of {sortedItems.length}</span>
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
