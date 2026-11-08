// components/vault/vanity-results-list.tsx — Virtualized Discovered Matches table filling its card with dedicated scroll container, sticky header, and sticky right action column
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { SortableColumnHeader, useSortableTable, type SortableColumnDef } from '@/components/ui/sortable-table'
import { BulkSaveProgressBar } from '@/components/vault/bulk-save-progress-bar'
import { CheckAllChainsPopover } from '@/components/vault/check-all-chains-popover'
import { VanityResultTableRow } from '@/components/vault/vanity-result-row'
import { VanityResultsToolbar } from '@/components/vault/vanity-results-toolbar'
import { fetchAddressBalanceQueued, hasPositiveBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
import { classifyBatch, matchesAddressTypeFilter, subscribeAddressTypes, type AddressTypeFilterOption } from '@/lib/address-type'
import { createBatchId, formatCanonicalWalletLabel } from '@/lib/batch-registry'
import { getStorageBackend, type BulkSaveProgress, type BulkWalletSaveItem } from '@/lib/storage-backend'
import { getEvmRegistryChains, normalizeChainSlug } from '@/lib/chains/registry'
import { getCachedWalletBalance, getHourlyChecksRemaining, isAddressCheckInFlight } from '@/lib/rpc'
import { parseSortParam, serializeSortParam } from '@/lib/sortable-table'
import type { MatchSyncStatus } from '@/lib/autostart-manager'
import { writeThroughSaveVanityMatch } from '@/lib/vanity-sync'
import { selectCustomChains, selectRpcUrls, selectTokens, useWalletStore } from '@/store/wallets'

export type VanityMatchSyncStatus = MatchSyncStatus | 'Not saved, retry'

export interface VanityMatchEntry {
  id: string; address: string; privateKey: `0x${string}`; matchedPattern: string; matchedLabel?: string
  highlightRanges: Array<[number, number]>; attempts: number; elapsedMs: number; syncStatus?: VanityMatchSyncStatus
  runId?: string
}

interface VanityResultsListProps {
  results: VanityMatchEntry[]; isGeneratorRunning?: boolean
  activeRunId?: string | null
  sortParam?: string; onSortParamChange?: (next: string) => void
  onUpdateMatchStatuses?: (updates: Record<string, VanityMatchSyncStatus>) => void
  onClearResults: () => void
}

const MAX_CHECK_PER_CLICK = 20, ROW_HEIGHT_PX = 56, OVERSCAN_ROWS = 6, VIEWPORT_HEIGHT_PX = 480
type VanityMatchSortCol = 'address' | 'attempts' | 'time' | 'balance'
const VANITY_MATCH_SORT_COLS: readonly VanityMatchSortCol[] = ['address', 'attempts', 'time', 'balance']

export const VanityResultsList = ({ results, isGeneratorRunning = false, activeRunId, sortParam, onSortParamChange, onUpdateMatchStatuses, onClearResults }: VanityResultsListProps): React.ReactElement | null => {
  const customChains = useWalletStore(selectCustomChains)
  const tokens = useWalletStore(selectTokens), rpcUrls = useWalletStore(selectRpcUrls)

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set()), [revealedId, setRevealedId] = useState<string | null>(null)
  const [checkAllItem, setCheckAllItem] = useState<VanityMatchEntry | null>(null), [labelPrefix, setLabelPrefix] = useState<string>('Vanity-')
  const [chain, setChain] = useState<string>('ethereum'), [includeTokens, setIncludeTokens] = useState<boolean>(false)
  const [typeFilter, setTypeFilter] = useState<AddressTypeFilterOption>('all'), [typeTick, setTypeTick] = useState<number>(0)
  const [balances, setBalances] = useState<Record<string, RowBalanceState>>({}), [isCheckingBatch, setIsCheckingBatch] = useState<boolean>(false), [isCheckingTypes, setIsCheckingTypes] = useState<boolean>(false)
  const [remainingChecks, setRemainingChecks] = useState<number>(() => getHourlyChecksRemaining()), [statusNote, setStatusNote] = useState<string | null>(null)
  const [bulkProgress, setBulkProgress] = useState<BulkSaveProgress | null>(null), [scrollTop, setScrollTop] = useState<number>(0)
  const evmChains = useMemo(() => getEvmRegistryChains(customChains), [customChains])
  const failedMatches = useMemo(() => results.filter((r) => r.syncStatus === 'Not saved, retry' || r.syncStatus === 'Local only'), [results])

  useEffect(() => subscribeAddressTypes(() => setTypeTick((t) => t + 1)), [])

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
    { key: 'balance', kind: 'number', defaultDirection: 'desc', getValue: (r) => resolvedBalances[rowKeyFor(r.address)]?.eth ?? '0' },
    { key: 'attempts', kind: 'number', defaultDirection: 'asc', getValue: (r) => r.attempts },
    { key: 'time', kind: 'number', defaultDirection: 'asc', getValue: (r) => r.elapsedMs },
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

  const saveMatchesToDatabase = async (itemsToSave: VanityMatchEntry[], addToWatchlist: boolean, listId?: string): Promise<void> => {
    if (itemsToSave.length === 0) return
    const cleanPrefix = labelPrefix.trim().replace(/[-_\s]+$/, '') || 'Vanity', batchId = createBatchId()
    const listIds = listId ? [listId] : addToWatchlist ? ['watchlist'] : []
    const shouldTrack = addToWatchlist || listId === 'watchlist'
    const pendingMap: Record<string, VanityMatchSyncStatus> = {}
    const bulkItems: BulkWalletSaveItem[] = []
    for (let i = 0; i < itemsToSave.length; i += 1) {
      const item = itemsToSave[i]
      if (!item.privateKey?.trim()) { pendingMap[item.id] = 'Not saved, retry'; continue }
      pendingMap[item.id] = 'Pending'
      const itemPrefix = item.matchedLabel?.trim() || cleanPrefix, canonicalLabel = formatCanonicalWalletLabel(itemPrefix, batchId, i + 1)
      const resolvedRunId = item.runId ?? activeRunId ?? undefined
      bulkItems.push({ id: item.id, label: canonicalLabel, chain, family: 'evm', address: item.address, batchId, ...(resolvedRunId ? { runId: resolvedRunId } : {}), ...(listIds.length > 0 ? { listIds } : {}), tracked: shouldTrack, isInternalBatch: shouldTrack, type: 'key', secretType: 'key', secret: item.privateKey.trim(), derivationPath: 'vanity/secp256k1' })
    }
    onUpdateMatchStatuses?.(pendingMap)
    if (bulkItems.length === 0) { setStatusNote('Not saved, retry — Closing this tab loses unsaved keys.'); return }
    try {
      const prog = await getStorageBackend('vanity').save(bulkItems, setBulkProgress, { source: 'vanity', actionType: 'manual-save' })
      const failedAddrs = new Set(prog.failures.map((f) => f.address?.toLowerCase()).filter((a): a is string => typeof a === 'string' && a.length > 0))
      const allSucceeded = prog.failed === 0 && prog.succeeded === bulkItems.length
      const nextStatuses: Record<string, VanityMatchSyncStatus> = {}
      let savedCount = 0
      for (let i = 0; i < itemsToSave.length; i += 1) {
        const item = itemsToSave[i], bulkItem = bulkItems.find((b) => b.id === item.id)
        const itemSucceeded = Boolean(bulkItem) && (allSucceeded || (prog.succeeded > 0 && failedAddrs.size > 0 && !failedAddrs.has(item.address.toLowerCase())))
        nextStatuses[item.id] = itemSucceeded ? 'Saved' : 'Not saved, retry'
        if (itemSucceeded && bulkItem) {
          savedCount += 1
          await writeThroughSaveVanityMatch({ ...item, syncStatus: 'Saved' })
          await useWalletStore.getState().addWallet({ id: bulkItem.id, label: bulkItem.label, batchId: bulkItem.batchId, runId: bulkItem.runId, index: i + 1, chain, chainFamily: 'evm', address: item.address, derivationPath: 'vanity/secp256k1', type: 'key', privateKey: item.privateKey.trim(), skipRemoteSync: true })
        }
      }
      onUpdateMatchStatuses?.(nextStatuses)
      setStatusNote(savedCount === itemsToSave.length ? (shouldTrack ? `Saved ${savedCount} & tracked in Watchlist` : listId ? `Saved ${savedCount} to list` : `Saved ${savedCount} vanity wallet(s)`) : 'Not saved, retry — Closing this tab loses unsaved keys.')
    } catch {
      const failedMap: Record<string, VanityMatchSyncStatus> = {}
      for (const item of itemsToSave) failedMap[item.id] = 'Not saved, retry'
      onUpdateMatchStatuses?.(failedMap)
      setStatusNote('Not saved, retry — Closing this tab loses unsaved keys.')
    }
    setTimeout(() => setStatusNote(null), 4000)
  }

  const handleSaveSelected = async (addToWatchlist: boolean, listId?: string): Promise<void> => {
    const picked = sortedResults.filter((r) => selectedIds.has(r.id)); if (picked.length === 0) return
    await saveMatchesToDatabase(picked, addToWatchlist, listId)
  }

  if (results.length === 0) return null
  const allSelected = sortedResults.length > 0 && sortedResults.every((r) => selectedIds.has(r.id))
  const stickyHeaderStyle = { top: '0px' }

  return (
    <section className="w-full min-w-0 border border-slate-800 bg-slate-950 rounded-lg">
      {bulkProgress && <div className="p-3 border-b border-slate-800"><BulkSaveProgressBar progress={bulkProgress} label="Vanity Bulk Save" /></div>}
      {failedMatches.length > 0 && (
        <div role="alert" className="px-3.5 py-2.5 border-b border-rose-700/60 bg-rose-950/40 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
          <span><strong className="font-semibold text-rose-300">Not saved, retry ({failedMatches.length}):</strong> Key is kept in memory only — closing this tab loses unsaved keys.</span>
          <button type="button" onClick={() => void saveMatchesToDatabase(failedMatches, false)} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-rose-500/60 bg-rose-900/60 text-rose-100 hover:bg-rose-800/80 font-mono font-semibold cursor-pointer">Retry ({failedMatches.length})</button>
        </div>
      )}
      {checkAllItem && <CheckAllChainsPopover address={checkAllItem.address} label={`Vanity ${checkAllItem.matchedPattern}`} onClose={() => setCheckAllItem(null)} onCompleted={() => setRemainingChecks(getHourlyChecksRemaining())} />}
      <VanityResultsToolbar
        sortedCount={sortedResults.length} totalCount={results.length} remainingChecks={remainingChecks} statusNote={statusNote}
        labelPrefix={labelPrefix} onLabelPrefixChange={setLabelPrefix} chain={chain} onChainChange={setChain} evmChains={evmChains}
        typeFilter={typeFilter} onTypeFilterChange={setTypeFilter} allSelected={allSelected} selectedCount={selectedIds.size}
        onToggleSelectAll={() => setSelectedIds(allSelected ? new Set() : new Set(sortedResults.map((r) => r.id)))}
        isCheckingTypes={isCheckingTypes} virtualizedRowsCount={virtualizedRows.length} onCheckPageTypes={() => void handleCheckPageTypes()}
        includeTokens={includeTokens} onIncludeTokensChange={setIncludeTokens} isGeneratorRunning={isGeneratorRunning} isCheckingBatch={isCheckingBatch}
        maxCheckPerClick={MAX_CHECK_PER_CLICK} onCheckSelected={() => void handleCheckSelected()} onSaveSelected={(w, listId) => void handleSaveSelected(w, listId)}
        onClear={() => { setSelectedIds(new Set()); setRevealedId(null); onClearResults() }}
      />
      <div
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        style={{ maxHeight: `${VIEWPORT_HEIGHT_PX}px` }}
        className="w-full overflow-auto bg-slate-950 [color-scheme:dark]"
      >
        <table className="w-full table-auto text-left border-collapse bg-slate-950">
          <thead style={stickyHeaderStyle} className="sticky top-0 z-20 bg-slate-950 border-b border-slate-700 text-xs font-medium text-slate-400">
            <tr>
              <th style={stickyHeaderStyle} className="sticky top-0 z-20 bg-slate-950 py-2 px-2.5 sm:px-3 w-9">
                <input type="checkbox" aria-label="Select all rows" checked={allSelected} onChange={() => setSelectedIds(allSelected ? new Set() : new Set(sortedResults.map((r) => r.id)))} title="Select all rows" className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
              </th>
              <SortableColumnHeader style={stickyHeaderStyle} column="address" label="Matched Address & Rule" activeSort={activeSort} onToggleSort={toggleSort} className="sticky top-0 z-20 bg-slate-950 py-2 px-2.5 sm:px-3" />
              <SortableColumnHeader style={stickyHeaderStyle} column="balance" label="Balance" activeSort={activeSort} onToggleSort={toggleSort} className="sticky top-0 z-20 bg-slate-950 py-2 px-2.5" />
              <SortableColumnHeader style={stickyHeaderStyle} column="attempts" label="Attempts" activeSort={activeSort} onToggleSort={toggleSort} className="hidden xl:table-cell sticky top-0 z-20 bg-slate-950 py-2 px-2 text-[11px] text-slate-500" />
              <SortableColumnHeader style={stickyHeaderStyle} column="time" label="Time" activeSort={activeSort} onToggleSort={toggleSort} className="hidden xl:table-cell sticky top-0 z-20 bg-slate-950 py-2 px-2 text-[11px] text-slate-500" />
              <th style={stickyHeaderStyle} className="hidden xl:table-cell sticky top-0 z-20 bg-slate-950 py-2 px-2.5 text-[11px] text-slate-500">Private Key</th>
              <th style={stickyHeaderStyle} className="sticky top-0 right-0 z-30 bg-slate-950 py-2 px-2.5 sm:px-3 text-right whitespace-nowrap border-l border-slate-800/80">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80 bg-slate-950">
            {topSpacerPx > 0 && <tr aria-hidden="true"><td colSpan={7} style={{ height: `${topSpacerPx}px` }} /></tr>}
            {virtualizedRows.map((item) => (
              <VanityResultTableRow
                key={`${item.address}-${item.id || item.attempts}`} item={item} defaultChain={chain} evmChains={evmChains} selected={selectedIds.has(item.id)} isRevealed={revealedId === item.id}
                balance={resolvedBalances[rowKeyFor(item.address)]} chainBalancesMap={resolvedBalances} isGeneratorRunning={isGeneratorRunning} remainingChecks={remainingChecks}
                onToggleSelect={(id) => setSelectedIds((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })}
                onToggleReveal={(id) => setRevealedId((prev) => (prev === id ? null : id))} onHideReveal={() => setRevealedId(null)}
                onCheckRow={(m, targetChain) => void handleCheckRow(m, targetChain)} onCheckAllChains={(m) => setCheckAllItem(m)}
                onRetrySave={(m) => void saveMatchesToDatabase([m], false)}
              />
            ))}
            {bottomSpacerPx > 0 && <tr aria-hidden="true"><td colSpan={7} style={{ height: `${bottomSpacerPx}px` }} /></tr>}
          </tbody>
        </table>
      </div>
      <div className="px-4 py-2.5 bg-slate-950 border-t border-slate-800 rounded-b-lg flex flex-wrap items-center justify-between gap-2 text-xs text-sky-300/90">
        <span className="inline-flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" /><span>Balance checks query public addresses only via the hardened RPC queue.</span></span>
        <span className="font-mono text-[11px] text-slate-400 tabular-nums">Virtualized DOM: {virtualizedRows.length}/{sortedResults.length.toLocaleString()} rows mounted</span>
      </div>
    </section>
  )
}
