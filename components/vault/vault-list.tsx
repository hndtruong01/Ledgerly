// components/vault/vault-list.tsx — Unified Wallets & Watchlist table with Track toggle (max 50), Track/Untrack batch, and manual Refresh watchlist (2m cooldown)
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getCachedWalletBalance, getWatchlistCooldownRemainingSec, markWatchlistRefreshStarted } from '@/lib/rpc'
import { selectCustomChains, selectRpcUrls, selectTokens, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'
import { VaultListPagination, VaultListToolbar } from '@/components/vault/vault-list-toolbar'
import {
  type BalanceSortField,
  buildUnifiedRows,
  fetchAddressBalanceQueued,
  type RowBalanceState,
  type UnifiedWalletRow,
} from '@/components/vault/wallet-balance-types'
import { WalletTableRow } from '@/components/vault/wallet-table-row'
import { MAX_WATCHLIST_WALLETS, WatchlistRefreshBar, type WatchlistRefreshSummary } from '@/components/vault/watchlist-refresh-bar'

const PAGE_SIZE = 25
const MAX_REFRESH_BATCH = 20

export const VaultList = (): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const customChains = useWalletStore(selectCustomChains)
  const tokens = useWalletStore(selectTokens)
  const rpcUrls = useWalletStore(selectRpcUrls)
  const updateWalletLabel = useWalletStore((s) => s.updateWalletLabel)
  const removeWallet = useWalletStore((s) => s.removeWallet)
  const toggleTrackedAddress = useWalletStore((s) => s.toggleTrackedAddress)
  const removeTrackedAddress = useWalletStore((s) => s.removeTrackedAddress)
  const revealSecret = useWalletStore((s) => s.revealSecret)

  const [viewMode, setViewMode] = useState<'all' | 'watchlist'>('all')
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [batchFilter, setBatchFilter] = useState<string>('all')
  const [hideZero, setHideZero] = useState<boolean>(false)
  const [sortBy, setSortBy] = useState<BalanceSortField>('default')
  const [page, setPage] = useState<number>(1)
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [balances, setBalances] = useState<Record<string, RowBalanceState>>({})
  const [isRefreshingBatch, setIsRefreshingBatch] = useState<boolean>(false)
  const [isRefreshingWatchlist, setIsRefreshingWatchlist] = useState<boolean>(false)
  const [watchlistSummary, setWatchlistSummary] = useState<WatchlistRefreshSummary | null>(null)
  const [cooldownSec, setCooldownSec] = useState<number>(() => getWatchlistCooldownRemainingSec())
  const cancelWatchlistRef = useRef<boolean>(false)

  useEffect(() => {
    if (cooldownSec <= 0) return
    const timer = setInterval(() => {
      const rem = getWatchlistCooldownRemainingSec()
      setCooldownSec(rem)
      if (rem <= 0) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [cooldownSec])

  const allRows = useMemo(() => buildUnifiedRows(wallets, trackedAddresses), [wallets, trackedAddresses])
  const trackedRows = useMemo(() => allRows.filter((r) => r.isTracked).slice(0, MAX_WATCHLIST_WALLETS), [allRows])
  const batchTags = useMemo(() => Array.from(new Set(allRows.map((r) => r.batchTag))).sort(), [allRows])
  const activeBatchRows = useMemo(() => (batchFilter === 'all' ? [] : allRows.filter((r) => r.batchTag === batchFilter)), [allRows, batchFilter])
  const activeBatchTrackedCount = useMemo(() => activeBatchRows.filter((r) => r.isTracked).length, [activeBatchRows])

  const resolvedBalances = useMemo(() => {
    const next: Record<string, RowBalanceState> = { ...balances }
    for (const r of allRows) {
      if (!next[r.rowKey]) {
        const cached = getCachedWalletBalance(r.chain, r.address)
        if (cached) {
          next[r.rowKey] = {
            eth: cached.entry.eth, usdt: cached.entry.usdt, usdc: cached.entry.usdc,
            status: 'OK', errorTooltip: cached.entry.endpointUsed ?? 'Cached (60s TTL)',
            updatedAt: cached.entry.updatedAt, isStale: !cached.isFresh,
            endpointUsed: cached.entry.endpointUsed, blockNumber: cached.entry.blockNumber,
          }
        }
      }
    }
    return next
  }, [allRows, balances])

  const baseRows = viewMode === 'watchlist' ? trackedRows : allRows

  const filteredAndSortedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const list = baseRows.filter((row) => {
      if (batchFilter !== 'all' && row.batchTag !== batchFilter) return false
      if (q && !row.label.toLowerCase().includes(q) && !row.address.toLowerCase().includes(q) && !row.batchTag.toLowerCase().includes(q)) return false
      if (hideZero) {
        const b = resolvedBalances[row.rowKey]
        if (b?.status === 'OK' && (parseFloat(b.eth || '0') || 0) === 0 && (parseFloat(b.usdt || '0') || 0) === 0 && (parseFloat(b.usdc || '0') || 0) === 0) return false
      }
      return true
    })
    if (sortBy === 'default') return list
    return [...list].sort((a, b) => {
      const ba = resolvedBalances[a.rowKey], bb = resolvedBalances[b.rowKey]
      if (sortBy === 'eth_desc') return (parseFloat(bb?.eth || '0') || 0) - (parseFloat(ba?.eth || '0') || 0)
      if (sortBy === 'eth_asc') return (parseFloat(ba?.eth || '0') || 0) - (parseFloat(bb?.eth || '0') || 0)
      if (sortBy === 'usdt_desc') return (parseFloat(bb?.usdt || '0') || 0) - (parseFloat(ba?.usdt || '0') || 0)
      if (sortBy === 'usdc_desc') return (parseFloat(bb?.usdc || '0') || 0) - (parseFloat(ba?.usdc || '0') || 0)
      return 0
    })
  }, [baseRows, searchQuery, batchFilter, hideZero, sortBy, resolvedBalances])

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedRows.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageRows = useMemo(() => filteredAndSortedRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [filteredAndSortedRows, safePage])

  const refreshSingleRow = useCallback(async (row: UnifiedWalletRow, bypassCache: boolean = false): Promise<RowBalanceState> => {
    setBalances((prev) => ({
      ...prev,
      [row.rowKey]: {
        eth: prev[row.rowKey]?.eth ?? null, usdt: prev[row.rowKey]?.usdt ?? null, usdc: prev[row.rowKey]?.usdc ?? null,
        status: prev[row.rowKey]?.status ?? 'Not checked', isRefreshing: true,
        errorTooltip: prev[row.rowKey]?.errorTooltip ?? 'Queued for balance refresh...',
        updatedAt: prev[row.rowKey]?.updatedAt ?? null, isStale: Boolean(prev[row.rowKey]?.eth),
        endpointUsed: prev[row.rowKey]?.endpointUsed ?? null, blockNumber: prev[row.rowKey]?.blockNumber ?? null,
      },
    }))
    const nextState = await fetchAddressBalanceQueued({ address: row.address, chain: row.chain, customChains, tokens, rpcUrls, prevBalance: resolvedBalances[row.rowKey], bypassCache })
    setBalances((prev) => ({ ...prev, [row.rowKey]: nextState }))
    return nextState
  }, [customChains, tokens, rpcUrls, resolvedBalances])

  const handleRefreshSelected = async (): Promise<void> => {
    if (isRefreshingBatch || isRefreshingWatchlist) return
    const targetRows = selectedKeys.size > 0
      ? filteredAndSortedRows.filter((r) => selectedKeys.has(r.rowKey)).slice(0, MAX_REFRESH_BATCH)
      : pageRows.slice(0, MAX_REFRESH_BATCH)
    if (targetRows.length === 0) return
    setIsRefreshingBatch(true)
    try { await Promise.all(targetRows.map((r) => refreshSingleRow(r, false))) }
    finally { setIsRefreshingBatch(false) }
  }

  const handleRefreshWatchlist = async (): Promise<void> => {
    if (isRefreshingWatchlist || trackedRows.length === 0 || getWatchlistCooldownRemainingSec() > 0) return
    cancelWatchlistRef.current = false
    markWatchlistRefreshStarted()
    setCooldownSec(getWatchlistCooldownRemainingSec())
    setIsRefreshingWatchlist(true)
    setWatchlistSummary({ total: trackedRows.length, completed: 0, ok: 0, rateLimited: 0, offline: 0, cancelled: false })
    try {
      await Promise.all(trackedRows.map(async (row) => {
        if (cancelWatchlistRef.current) return
        const res = await refreshSingleRow(row, false)
        if (cancelWatchlistRef.current) return
        setWatchlistSummary((prev) => prev ? {
          ...prev,
          completed: prev.completed + 1,
          ok: prev.ok + (res.status === 'OK' ? 1 : 0),
          rateLimited: prev.rateLimited + (res.status === 'Rate limited' ? 1 : 0),
          offline: prev.offline + (res.status === 'Offline' ? 1 : 0),
        } : null)
      }))
    } finally {
      setIsRefreshingWatchlist(false)
    }
  }

  const handleCancelWatchlist = (): void => {
    cancelWatchlistRef.current = true
    setIsRefreshingWatchlist(false)
    setWatchlistSummary((prev) => (prev ? { ...prev, cancelled: true } : null))
  }

  const handleToggleTrackRow = (row: UnifiedWalletRow): void => {
    if (!row.isTracked && trackedRows.length >= MAX_WATCHLIST_WALLETS) return
    toggleTrackedAddress({ address: row.address, chain: row.chain, label: row.label, derivationPath: row.derivationPath })
  }

  const handleTrackBatchSlice = (startIndex: number, endIndex: number): void => {
    const slice = activeBatchRows.slice(startIndex, Math.min(endIndex, startIndex + MAX_WATCHLIST_WALLETS))
    let slotsLeft = Math.max(0, MAX_WATCHLIST_WALLETS - trackedRows.length)
    for (const row of slice) {
      if (!row.isTracked && slotsLeft > 0) {
        toggleTrackedAddress({ address: row.address, chain: row.chain, label: row.label, derivationPath: row.derivationPath })
        slotsLeft -= 1
      }
    }
  }

  const handleUntrackBatch = (): void => {
    for (const row of activeBatchRows) {
      if (row.isTracked) toggleTrackedAddress({ address: row.address, chain: row.chain, label: row.label, derivationPath: row.derivationPath })
    }
  }

  const totals = useMemo(() => filteredAndSortedRows.reduce((acc, r) => {
    const b = resolvedBalances[r.rowKey]
    acc.eth += parseFloat(b?.eth || '0') || 0; acc.usdt += parseFloat(b?.usdt || '0') || 0; acc.usdc += parseFloat(b?.usdc || '0') || 0
    return acc
  }, { eth: 0, usdt: 0, usdc: 0 }), [filteredAndSortedRows, resolvedBalances])

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg overflow-hidden">
      <WatchlistRefreshBar
        viewMode={viewMode} onViewModeChange={(m) => { setViewMode(m); setPage(1) }}
        totalWalletsCount={allRows.length} trackedCount={trackedRows.length}
        isRefreshingWatchlist={isRefreshingWatchlist} cooldownSec={cooldownSec} summary={watchlistSummary}
        onRefreshWatchlist={() => void handleRefreshWatchlist()} onCancelWatchlist={handleCancelWatchlist}
        batchFilter={batchFilter} batchTotalCount={activeBatchRows.length} batchTrackedCount={activeBatchTrackedCount}
        onTrackBatchSlice={handleTrackBatchSlice} onUntrackBatch={handleUntrackBatch}
      />
      <VaultListToolbar
        visibleCount={filteredAndSortedRows.length} totalCount={baseRows.length} pageCount={pageRows.length}
        selectedCount={selectedKeys.size} maxRefreshBatch={MAX_REFRESH_BATCH} isRefreshingBatch={isRefreshingBatch}
        searchQuery={searchQuery} onSearchChange={(q) => { setSearchQuery(q); setPage(1) }}
        batchFilter={batchFilter} batchTags={batchTags} onBatchFilterChange={(b) => { setBatchFilter(b); setPage(1) }}
        sortBy={sortBy} onSortChange={setSortBy} hideZero={hideZero} onHideZeroChange={(h) => { setHideZero(h); setPage(1) }}
        onRefreshSelected={() => void handleRefreshSelected()}
      />
      {pageRows.length === 0 ? (
        <div className="p-10 text-center text-xs text-slate-400">
          {viewMode === 'watchlist' ? 'No tracked wallets in Watchlist (max 50). Click Track on any wallet or Track batch to add.' : 'No wallets or tracked addresses match your current filters.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-medium text-slate-400 bg-slate-950/70">
                <th className="py-2.5 px-3 w-9">
                  <input type="checkbox" checked={pageRows.slice(0, MAX_REFRESH_BATCH).length > 0 && pageRows.slice(0, MAX_REFRESH_BATCH).every((r) => selectedKeys.has(r.rowKey))} onChange={() => { const ps = pageRows.slice(0, MAX_REFRESH_BATCH); setSelectedKeys(ps.every((r) => selectedKeys.has(r.rowKey)) ? new Set() : new Set(ps.map((r) => r.rowKey))) }} title="Select up to 20 rows on this page" className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
                </th>
                <th className="py-2.5 px-3">Label</th><th className="py-2.5 px-3">Batch</th><th className="py-2.5 px-3">Address</th>
                <th className="py-2.5 px-3 text-right">ETH</th><th className="py-2.5 px-3 text-right">USDT</th><th className="py-2.5 px-3 text-right">USDC</th>
                <th className="py-2.5 px-3">Status</th><th className="py-2.5 px-3">Last Checked</th><th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {pageRows.map((row) => (
                <WalletTableRow
                  key={row.rowKey} row={row} balance={resolvedBalances[row.rowKey]} selected={selectedKeys.has(row.rowKey)}
                  isWatchlistFull={trackedRows.length >= MAX_WATCHLIST_WALLETS}
                  onToggleSelect={(rk) => setSelectedKeys((p) => { const n = new Set(p); if (n.has(rk)) n.delete(rk); else if (n.size < MAX_REFRESH_BATCH) n.add(rk); return n })}
                  onSaveLabel={updateWalletLabel}
                  onResolveSecret={(id) => { const p = revealSecret(id); return p?.seedPhrase ?? p?.secret ?? null }}
                  onToggleTrack={handleToggleTrackRow} onRefreshRow={(r) => void refreshSingleRow(r, true)}
                  onDeleteRow={(r) => { if (r.walletId) removeWallet(r.walletId); if (r.trackedId) removeTrackedAddress(r.trackedId) }}
                />
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-700 bg-slate-950/90 text-xs font-semibold text-slate-200">
              <tr>
                <td className="py-2.5 px-3" colSpan={4}>Total ({filteredAndSortedRows.length} addresses)</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">{totals.eth.toFixed(4)}</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">{totals.usdt.toFixed(4)}</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">{totals.usdc.toFixed(4)}</td>
                <td className="py-2.5 px-3" colSpan={3}></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <VaultListPagination page={safePage} totalPages={totalPages} pageSize={PAGE_SIZE} onPrev={() => setPage((p) => Math.max(1, p - 1))} onNext={() => setPage((p) => Math.min(totalPages, p + 1))} />
    </section>
  )
}
