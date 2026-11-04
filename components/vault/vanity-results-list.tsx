// components/vault/vanity-results-list.tsx — Virtualized Discovered Matches table with stable unique row keys and hardened column layout
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { SortableColumnHeader, useSortableTable, type SortableColumnDef } from '@/components/ui/sortable-table'
import { BulkSaveProgressBar } from '@/components/vault/bulk-save-progress-bar'
import { CheckAllChainsPopover } from '@/components/vault/check-all-chains-popover'
import { VanityResultTableRow } from '@/components/vault/vanity-result-row'
import { VanityResultsToolbar } from '@/components/vault/vanity-results-toolbar'
import { fetchAddressBalanceQueued, hasPositiveBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
import { MAX_WATCHLIST_WALLETS } from '@/components/vault/watchlist-refresh-bar'
import { classifyBatch, matchesAddressTypeFilter, subscribeAddressTypes, type AddressTypeFilterOption } from '@/lib/address-type'
import { createBatchId, formatCanonicalWalletLabel } from '@/lib/batch-registry'
import { saveWalletsChunkedBulk, type BulkSaveProgress, type BulkWalletSaveItem } from '@/lib/bulk-sync-client'
import { getEvmRegistryChains, normalizeChainSlug } from '@/lib/chains/registry'
import { getCachedWalletBalance, getHourlyChecksRemaining, isAddressCheckInFlight } from '@/lib/rpc'
import { parseSortParam, serializeSortParam } from '@/lib/sortable-table'
import type { MatchSyncStatus } from '@/lib/autostart-manager'
import { selectCustomChains, selectRpcUrls, selectTokens, selectTrackedAddresses, useWalletStore } from '@/store/wallets'

export interface VanityMatchEntry {
  id: string; address: string; privateKey: `0x${string}`; matchedPattern: string; matchedLabel?: string
  highlightRanges: Array<[number, number]>; attempts: number; elapsedMs: number; syncStatus?: MatchSyncStatus
  runId?: string
}

interface VanityResultsListProps {
  results: VanityMatchEntry[]; isGeneratorRunning?: boolean
  activeRunId?: string | null
  sortParam?: string; onSortParamChange?: (next: string) => void
  onClearResults: () => void
}

const MAX_CHECK_PER_CLICK = 20, ROW_HEIGHT_PX = 52, OVERSCAN_ROWS = 6, VIEWPORT_HEIGHT_PX = 480
type VanityMatchSortCol = 'address' | 'attempts' | 'time' | 'balance'
const VANITY_MATCH_SORT_COLS: readonly VanityMatchSortCol[] = ['address', 'attempts', 'time', 'balance']

export const VanityResultsList = ({ results, isGeneratorRunning = false, activeRunId, sortParam, onSortParamChange, onClearResults }: VanityResultsListProps): React.ReactElement | null => {
  const addWallet = useWalletStore((s) => s.addWallet), toggleTrackedAddress = useWalletStore((s) => s.toggleTrackedAddress)
  const trackedAddresses = useWalletStore(selectTrackedAddresses), customChains = useWalletStore(selectCustomChains)
  const tokens = useWalletStore(selectTokens), rpcUrls = useWalletStore(selectRpcUrls)

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set()), [revealedId, setRevealedId] = useState<string | null>(null)
  const [checkAllItem, setCheckAllItem] = useState<VanityMatchEntry | null>(null), [labelPrefix, setLabelPrefix] = useState<string>('Vanity-')
  const [chain, setChain] = useState<string>('ethereum'), [includeTokens, setIncludeTokens] = useState<boolean>(false)
  const [typeFilter, setTypeFilter] = useState<AddressTypeFilterOption>('all'), [typeTick, setTypeTick] = useState<number>(0)
  const [balances, setBalances] = useState<Record<string, RowBalanceState>>({}), [isCheckingBatch, setIsCheckingBatch] = useState<boolean>(false), [isCheckingTypes, setIsCheckingTypes] = useState<boolean>(false)
  const [remainingChecks, setRemainingChecks] = useState<number>(() => getHourlyChecksRemaining()), [statusNote, setStatusNote] = useState<string | null>(null)
  const [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null), [toolbarHeight, setToolbarHeight] = useState<number>(64), [scrollTop, setScrollTop] = useState<number>(0)
  const toolbarRef = useRef<HTMLDivElement | null>(null)
  const evmChains = useMemo(() => getEvmRegistryChains(customChains), [customChains])

  useEffect(() => subscribeAddressTypes(() => setTypeTick((t) => t + 1)), [])

  useEffect(() => {
    const el = toolbarRef.current; if (!el) return
    const updateHeight = (): void => { const h = Math.ceil(el.getBoundingClientRect().height); if (h > 0) setToolbarHeight(h) }
    updateHeight()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => updateHeight()); observer.observe(el)
    return () => observer.disconnect()
  }, [results.length, statusNote])

  const rowKeyFor = useCallback((addr: string, chainKey: string = chain): string => `${chainKey.toLowerCase()}:${addr.toLowerCase()}`, [chain])

  const resolvedBalances = useMemo(() => {
    const next: Record<string, RowBalanceState> = { ...balances }
    for (const r of results) {
      const rk = rowKeyFor(r.address), cached = !next[rk] ? getCachedWalletBalance(chain, r.address) : null
      if (cached) next[rk] = { eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc, status: 'OK', errorTooltip: cached.entry.endpointUsed ?? 'Cached (60s TTL)', updatedAt: cached.entry.updatedAt, isStale: !cached.isFresh, endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber }
    }
    return next
  }, [results, balances, chain, rowKeyFor])

  const filteredResults = useMemo(() => {
    void typeTick
    return typeFilter === 'all' ? results : results.filter((r) => matchesAddressTypeFilter(r.address, chain, typeFilter))
  }, [results, typeFilter, chain, typeTick])

  const matchColumns = useMemo<ReadonlyArray<SortableColumnDef<VanityMatchEntry, VanityMatchSortCol>>>(() => [
    { key: 'address', kind: 'address', defaultDirection: 'asc', getValue: (r) => r.address },
    { key: 'attempts', kind: 'number', defaultDirection: 'asc', getValue: (r) => r.attempts },
    { key: 'time', kind: 'number', defaultDirection: 'asc', getValue: (r) => r.elapsedMs },
    { key: 'balance', kind: 'number', defaultDirection: 'desc', getValue: (r) => resolvedBalances[rowKeyFor(r.address)]?.eth ?? '0' },
  ], [resolvedBalances, rowKeyFor])

  const externalSort = useMemo(() => sortParam ? parseSortParam(sortParam, VANITY_MATCH_SORT_COLS, { column: 'attempts', direction: 'asc' }) : undefined, [sortParam])
  const { sortedRows: sortedResults, sort: activeSort, toggleSort } = useSortableTable({
    rows: filteredResults, columns: matchColumns, defaultSort: { column: 'attempts', direction: 'asc' }, externalSort,
    onSortChange: (next) => onSortParamChange?.(serializeSortParam(next)),
    tieBreaker: (a, b) => (hasPositiveBalance(resolvedBalances[rowKeyFor(b.address)]) ? 1 : 0) - (hasPositiveBalance(resolvedBalances[rowKeyFor(a.address)]) ? 1 : 0),
  })

  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT_PX) - OVERSCAN_ROWS)
  const visibleRowCount = Math.ceil(VIEWPORT_HEIGHT_PX / ROW_HEIGHT_PX) + OVERSCAN_ROWS * 2
  const endIndex = Math.min(sortedResults.length, startIndex + visibleRowCount)
  const virtualizedRows = useMemo(() => sortedResults.slice(startIndex, endIndex), [sortedResults, startIndex, endIndex])
  const topSpacerPx = startIndex * ROW_HEIGHT_PX
  const bottomSpacerPx = Math.max(0, (sortedResults.length - endIndex) * ROW_HEIGHT_PX)

  const executeCheckAddress = useCallback(async (item: VanityMatchEntry, bypassCache: boolean, targetChain?: string): Promise<void> => {
    const checkChain = normalizeChainSlug(targetChain ?? chain), rk = rowKeyFor(item.address, checkChain)
    setBalances((prev) => ({ ...prev, [rk]: { eth: prev[rk]?.eth ?? null, usdt: prev[rk]?.usdt ?? null, usdc: prev[rk]?.usdc ?? null, status: prev[rk]?.status ?? 'Not checked', isRefreshing: true, errorTooltip: 'Checking via hardened RPC queue...', updatedAt: prev[rk]?.updatedAt ?? null, isStale: Boolean(prev[rk]?.eth), endpointUsed: prev[rk]?.endpointUsed ?? null, blockNumber: prev[rk]?.blockNumber ?? null } }))
    const nextState = await fetchAddressBalanceQueued({ address: item.address, chain: checkChain, customChains, tokens, rpcUrls, prevBalance: resolvedBalances[rk], bypassCache, includeTokens, consumeQuota: true })
    setBalances((prev) => ({ ...prev, [rk]: nextState })); setRemainingChecks(getHourlyChecksRemaining())
  }, [chain, customChains, tokens, rpcUrls, resolvedBalances, rowKeyFor, includeTokens])

  const handleCheckRow = async (item: VanityMatchEntry, targetChain?: string): Promise<void> => {
    const checkChain = normalizeChainSlug(targetChain ?? chain)
    if (isGeneratorRunning || isAddressCheckInFlight(checkChain, item.address)) return
    if (getHourlyChecksRemaining() <= 0) { setStatusNote('Hourly cap reached (60/60 checks used).'); return }
    await executeCheckAddress(item, true, checkChain)
  }

  const handleCheckSelected = async (): Promise<void> => {
    if (isGeneratorRunning || isCheckingBatch) return
    const picked = sortedResults.filter((r) => selectedIds.has(r.id)).slice(0, MAX_CHECK_PER_CLICK); if (picked.length === 0) return
    const rem = getHourlyChecksRemaining(); if (rem <= 0) { setStatusNote('Hourly cap reached (60/60 checks used).'); return }
    setIsCheckingBatch(true)
    try { await Promise.all(picked.slice(0, rem).map((item) => executeCheckAddress(item, false, chain))) } finally { setIsCheckingBatch(false) }
  }

  const handleCheckPageTypes = async (): Promise<void> => {
    if (isCheckingTypes || virtualizedRows.length === 0) return
    setIsCheckingTypes(true)
    try { await classifyBatch(virtualizedRows.slice(0, 50).map((r) => r.address), chain, { max: 50, userRpcMap: rpcUrls }) }
    finally { setIsCheckingTypes(false) }
  }

  const handleSaveSelected = async (addToWatchlist: boolean): Promise<void> => {
    const picked = sortedResults.filter((r) => selectedIds.has(r.id)); if (picked.length === 0) return
    const cleanPrefix = labelPrefix.trim().replace(/[-_\s]+$/, '') || 'Vanity', batchId = createBatchId()
    let slotsLeft = Math.max(0, MAX_WATCHLIST_WALLETS - trackedAddresses.filter((t) => t.tracked).length), trackedAdded = 0
    const bulkItems: BulkWalletSaveItem[] = []
    try {
      for (let i = 0; i < picked.length; i += 1) {
        const item = picked[i], snap = resolvedBalances[rowKeyFor(item.address)]?.snapshot ?? null
        if (!item.privateKey?.trim()) throw new Error('Refusing to save vanity match: Private key is missing')
        const patternBatchTag = (item.matchedLabel?.trim() || item.matchedPattern || cleanPrefix).slice(0, 30)
        const itemPrefix = item.matchedLabel?.trim() || cleanPrefix, canonicalLabel = formatCanonicalWalletLabel(itemPrefix, batchId, i + 1)
        const resolvedRunId = item.runId ?? activeRunId ?? undefined
        const created = await addWallet({ label: canonicalLabel, labelPrefix: itemPrefix, batchId, ...(resolvedRunId ? { runId: resolvedRunId } : {}), index: i + 1, batchTag: patternBatchTag, chain, address: item.address, derivationPath: 'vanity/secp256k1', type: 'key', privateKey: item.privateKey, balance: snap, skipRemoteSync: true })
        let shouldTrack = false
        if (addToWatchlist && slotsLeft > 0) {
          slotsLeft -= 1; trackedAdded += 1; shouldTrack = true
          toggleTrackedAddress({ address: item.address, chain, label: created.label, derivationPath: 'vanity/secp256k1', sourceWalletId: created.id, isInternalBatch: true })
        }
        bulkItems.push({ id: created.id, label: created.label, chain, family: 'evm', address: item.address, batchId, ...(resolvedRunId ? { runId: resolvedRunId } : {}), tracked: shouldTrack, isInternalBatch: shouldTrack, type: 'key', secretType: 'key', secret: item.privateKey, derivationPath: 'vanity/secp256k1' })
      }
      await saveWalletsChunkedBulk(bulkItems, setBulkProgress)
      setStatusNote(addToWatchlist ? `Saved ${picked.length} & tracked ${trackedAdded} in Watchlist` : `Saved ${picked.length} vanity wallet(s)`)
    } catch (err: unknown) { setStatusNote(err instanceof Error ? err.message : 'Failed to save vanity wallet') }
    setTimeout(() => setStatusNote(null), 3500)
  }

  if (results.length === 0) return null
  const allSelected = sortedResults.length > 0 && sortedResults.every((r) => selectedIds.has(r.id))
  const stickyHeaderStyle = { top: '0px' }

  return (
    <section style={{ ['--vanity-toolbar-h' as string]: `${toolbarHeight}px` }} className="w-full max-w-full overflow-hidden border border-slate-800 bg-slate-900/60 rounded-lg">
      {bulkProgress && <div className="p-3 border-b border-slate-800"><BulkSaveProgressBar progress={bulkProgress} label="Vanity Bulk Save" /></div>}
      {checkAllItem && <CheckAllChainsPopover address={checkAllItem.address} label={`Vanity ${checkAllItem.matchedPattern}`} onClose={() => setCheckAllItem(null)} onCompleted={() => setRemainingChecks(getHourlyChecksRemaining())} />}
      <VanityResultsToolbar
        toolbarRef={toolbarRef} sortedCount={sortedResults.length} totalCount={results.length} remainingChecks={remainingChecks} statusNote={statusNote}
        labelPrefix={labelPrefix} onLabelPrefixChange={setLabelPrefix} chain={chain} onChainChange={setChain} evmChains={evmChains}
        typeFilter={typeFilter} onTypeFilterChange={setTypeFilter} allSelected={allSelected} selectedCount={selectedIds.size}
        onToggleSelectAll={() => setSelectedIds(allSelected ? new Set() : new Set(sortedResults.map((r) => r.id)))}
        isCheckingTypes={isCheckingTypes} virtualizedRowsCount={virtualizedRows.length} onCheckPageTypes={() => void handleCheckPageTypes()}
        includeTokens={includeTokens} onIncludeTokensChange={setIncludeTokens} isGeneratorRunning={isGeneratorRunning} isCheckingBatch={isCheckingBatch}
        maxCheckPerClick={MAX_CHECK_PER_CLICK} onCheckSelected={() => void handleCheckSelected()} onSaveSelected={(w) => void handleSaveSelected(w)}
        onClear={() => { setSelectedIds(new Set()); setRevealedId(null); onClearResults() }}
      />
      <div onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)} style={{ maxHeight: `${VIEWPORT_HEIGHT_PX}px` }} className="w-full max-w-full overflow-auto">
        <table className="w-full table-auto text-left border-collapse">
          <thead style={stickyHeaderStyle} className="sticky z-10 bg-slate-950 border-b border-slate-700 text-xs font-medium text-slate-400">
            <tr>
              <th style={stickyHeaderStyle} className="sticky z-10 bg-slate-950 py-2 px-2 sm:px-3 w-8 sm:w-10"><input type="checkbox" aria-label="Select all rows" checked={allSelected} onChange={() => setSelectedIds(allSelected ? new Set() : new Set(sortedResults.map((r) => r.id)))} title="Select all rows" className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" /></th>
              <SortableColumnHeader style={stickyHeaderStyle} column="address" label="Matched Address & Rule" activeSort={activeSort} onToggleSort={toggleSort} className="sticky z-10 bg-slate-950 py-2 px-2 sm:px-3" />
              <SortableColumnHeader style={stickyHeaderStyle} column="attempts" label="Attempts" activeSort={activeSort} onToggleSort={toggleSort} className="hidden lg:table-cell sticky z-10 bg-slate-950 py-2 px-2.5" />
              <SortableColumnHeader style={stickyHeaderStyle} column="time" label="Time" activeSort={activeSort} onToggleSort={toggleSort} className="hidden lg:table-cell sticky z-10 bg-slate-950 py-2 px-2.5" />
              <SortableColumnHeader style={stickyHeaderStyle} column="balance" label="Balance" activeSort={activeSort} onToggleSort={toggleSort} className="sticky z-10 bg-slate-950 py-2 px-2 sm:px-2.5" />
              <th style={stickyHeaderStyle} className="sticky z-10 bg-slate-950 py-2 px-2 sm:px-2.5">Private Key</th>
              <th style={stickyHeaderStyle} className="sticky z-10 bg-slate-950 py-2 px-2 sm:px-3 text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {topSpacerPx > 0 && <tr aria-hidden="true"><td colSpan={7} style={{ height: `${topSpacerPx}px` }} /></tr>}
            {virtualizedRows.map((item) => (
              <VanityResultTableRow
                key={`${item.address}-${item.id || item.attempts}`} item={item} defaultChain={chain} evmChains={evmChains} selected={selectedIds.has(item.id)} isRevealed={revealedId === item.id}
                balance={resolvedBalances[rowKeyFor(item.address)]} chainBalancesMap={resolvedBalances} isGeneratorRunning={isGeneratorRunning} remainingChecks={remainingChecks}
                onToggleSelect={(id) => setSelectedIds((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })}
                onToggleReveal={(id) => setRevealedId((prev) => (prev === id ? null : id))} onHideReveal={() => setRevealedId(null)}
                onCheckRow={(m, targetChain) => void handleCheckRow(m, targetChain)} onCheckAllChains={(m) => setCheckAllItem(m)}
              />
            ))}
            {bottomSpacerPx > 0 && <tr aria-hidden="true"><td colSpan={7} style={{ height: `${bottomSpacerPx}px` }} /></tr>}
          </tbody>
        </table>
      </div>
      <div className="px-4 py-2.5 bg-slate-950/80 border-t border-slate-800 rounded-b-lg flex items-center justify-between gap-2 text-xs text-sky-300/90">
        <span className="inline-flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" /><span>Balance checks query public addresses only via the hardened RPC queue.</span></span>
        <span className="font-mono text-[11px] text-slate-400 tabular-nums">Virtualized DOM: {virtualizedRows.length}/{sortedResults.length.toLocaleString()} rows mounted</span>
      </div>
    </section>
  )
}
