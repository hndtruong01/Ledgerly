// components/vault/activity-history-tab.tsx — History tab in Activity: merged normal/internal/token txs (50/page + Load more), 2-min manual refresh, Counterparties panel, filters, summary totals, and CSV export
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Copy, Download, ExternalLink, History, PlusCircle, RefreshCw } from 'lucide-react'
import { ActivityCounterpartiesPanel } from '@/components/vault/activity-counterparties-panel'
import { LookalikeBadge } from '@/components/vault/lookalike-badge'
import {
  type AddressHistorySnapshot,
  buildCounterpartiesRanking,
  exportHistoryRowsToCsv,
  fetchAddressFullHistory,
  getCachedAddressHistory,
  getRefreshCooldownSeconds,
  HISTORY_PAGE_SIZE,
} from '@/lib/activity-history'
import { getExplorerTxUrl } from '@/lib/activity-rpc'
import { selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

export const ActivityHistoryTab = (): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const toggleTrackedAddress = useWalletStore((s) => s.toggleTrackedAddress)

  const selectableAccounts = useMemo(() => {
    const list: Array<{ key: string; address: string; chain: string; label: string; kind: 'Wallet' | 'Watchlist' }> = []
    for (const w of wallets) {
      list.push({ key: `w:${w.id}`, address: w.address, chain: w.chain || 'ethereum', label: w.label || 'Wallet', kind: 'Wallet' })
    }
    for (const t of trackedAddresses) {
      list.push({ key: `t:${t.id}`, address: t.address, chain: t.chain || 'ethereum', label: t.label || 'Watchlist', kind: 'Watchlist' })
    }
    return list
  }, [wallets, trackedAddresses])

  const [selectedKey, setSelectedKey] = useState<string>('')
  const [snapshot, setSnapshot] = useState<AddressHistorySnapshot | null>(null)
  const [visibleLimit, setVisibleLimit] = useState<number>(HISTORY_PAGE_SIZE)
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const [cooldownSec, setCooldownSec] = useState<number>(0)

  const [dirFilter, setDirFilter] = useState<'ALL' | 'IN' | 'OUT' | 'SELF'>('ALL')
  const [assetFilter, setAssetFilter] = useState<string>('ALL')
  const [dateFrom, setDateFrom] = useState<string>('')
  const [dateTo, setDateTo] = useState<string>('')
  const [minValue, setMinValue] = useState<string>('')
  const [hideFailed, setHideFailed] = useState<boolean>(false)
  const [selectedCounterparty, setSelectedCounterparty] = useState<string | null>(null)

  const activeAccount = useMemo(
    () => selectableAccounts.find((a) => a.key === selectedKey) ?? selectableAccounts[0] ?? null,
    [selectableAccounts, selectedKey]
  )

  const myAddressLabels = useMemo(() => {
    const m = new Map<string, string>()
    for (const t of trackedAddresses) m.set(t.address.trim().toLowerCase(), t.label || 'Watchlist')
    for (const w of wallets) m.set(w.address.trim().toLowerCase(), w.label || 'Wallet')
    return m
  }, [wallets, trackedAddresses])

  const trackedAddressSet = useMemo(
    () => new Set(trackedAddresses.filter((t) => t.tracked).map((t) => t.address.trim().toLowerCase())),
    [trackedAddresses]
  )

  const showToast = useCallback((msg: string): void => {
    setToastMsg(msg)
    setTimeout(() => setToastMsg(null), 2400)
  }, [])

  const loadHistory = useCallback(async (acct: { address: string; chain: string }, page = 1, forceRefresh = false): Promise<void> => {
    setIsLoading(true); setError(null)
    try {
      const res = await fetchAddressFullHistory({ address: acct.address, chain: acct.chain, page, forceRefresh })
      setSnapshot(res)
      setCooldownSec(getRefreshCooldownSeconds(acct.chain, acct.address))
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load address history')
    } finally { setIsLoading(false) }
  }, [])

  useEffect(() => {
    if (!activeAccount) return
    const cached = getCachedAddressHistory(activeAccount.chain, activeAccount.address)
    if (cached) {
      setSnapshot(cached)
      setCooldownSec(getRefreshCooldownSeconds(activeAccount.chain, activeAccount.address))
    } else {
      void loadHistory(activeAccount, 1, false)
    }
  }, [activeAccount, loadHistory])

  useEffect(() => {
    if (!activeAccount) return
    const timer = setInterval(() => {
      setCooldownSec(getRefreshCooldownSeconds(activeAccount.chain, activeAccount.address))
    }, 1000)
    return () => clearInterval(timer)
  }, [activeAccount])

  const availableAssets = useMemo(() => {
    const s = new Set<string>()
    for (const item of snapshot?.items ?? []) s.add(item.symbol)
    return Array.from(s)
  }, [snapshot])

  const filteredItems = useMemo(() => {
    if (!snapshot) return []
    const minNum = parseFloat(minValue)
    const hasMin = Number.isFinite(minNum) && minNum > 0
    const fromSec = dateFrom ? Math.floor(new Date(`${dateFrom}T00:00:00Z`).getTime() / 1000) : 0
    const toSec = dateTo ? Math.floor(new Date(`${dateTo}T23:59:59Z`).getTime() / 1000) : 0
    const cpLower = selectedCounterparty?.toLowerCase() ?? null

    return snapshot.items.filter((tx) => {
      if (dirFilter !== 'ALL' && tx.direction !== dirFilter) return false
      if (assetFilter !== 'ALL' && tx.symbol !== assetFilter) return false
      if (hideFailed && tx.status === 'failed') return false
      if (hasMin && tx.valueNumeric < minNum) return false
      if (fromSec > 0 && tx.timestampSec < fromSec) return false
      if (toSec > 0 && tx.timestampSec > toSec) return false
      if (cpLower && tx.counterparty.toLowerCase() !== cpLower) return false
      return true
    })
  }, [snapshot, dirFilter, assetFilter, hideFailed, minValue, dateFrom, dateTo, selectedCounterparty])

  const summary = useMemo(() => {
    let totalIn = 0, totalOut = 0, firstSec = 0, lastSec = 0
    for (const tx of filteredItems) {
      if (tx.direction === 'IN') totalIn += tx.valueNumeric
      else if (tx.direction === 'OUT') totalOut += tx.valueNumeric
      if (tx.timestampSec > 0) {
        firstSec = firstSec > 0 ? Math.min(firstSec, tx.timestampSec) : tx.timestampSec
        lastSec = Math.max(lastSec, tx.timestampSec)
      }
    }
    return {
      totalIn,
      totalOut,
      netChange: totalIn - totalOut,
      firstActivity: firstSec > 0 ? new Date(firstSec * 1000).toISOString().replace('T', ' ').slice(0, 19) : '—',
      lastActivity: lastSec > 0 ? new Date(lastSec * 1000).toISOString().replace('T', ' ').slice(0, 19) : '—',
    }
  }, [filteredItems])

  const counterparties = useMemo(() => buildCounterpartiesRanking(snapshot?.items ?? []), [snapshot])
  const visibleRows = useMemo(() => filteredItems.slice(0, visibleLimit), [filteredItems, visibleLimit])

  const handleLoadMore = async (): Promise<void> => {
    if (!activeAccount || !snapshot) return
    if (visibleLimit < filteredItems.length) {
      setVisibleLimit((prev) => prev + HISTORY_PAGE_SIZE)
      return
    }
    if (snapshot.hasMore) {
      await loadHistory(activeAccount, snapshot.pagesLoaded + 1, false)
      setVisibleLimit((prev) => prev + HISTORY_PAGE_SIZE)
    }
  }

  const handleExportCsv = (): void => {
    const csv = exportHistoryRowsToCsv(filteredItems)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `history-${activeAccount?.address.slice(0, 8) ?? 'wallet'}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    showToast(`Exported ${filteredItems.length} rows to CSV`)
  }

  const handleAddToWatchlist = (address: string): void => {
    if (!trackedAddressSet.has(address.trim().toLowerCase())) {
      toggleTrackedAddress({
        address, label: `Counterparty ${address.slice(0, 6)}`, chain: activeAccount?.chain ?? 'ethereum',
        derivationPath: 'watch:HistoryCounterparty', derivationIndex: 0, sourceWalletId: 'activity-history',
      })
    }
    showToast(`Added ${address.slice(0, 8)}… to Watchlist`)
  }

  if (selectableAccounts.length === 0) {
    return (
      <div className="p-8 rounded-lg border border-slate-800 bg-slate-900/50 text-center text-xs font-mono text-slate-400">
        Add a wallet or watchlist address first to inspect its merged history.
      </div>
    )
  }

  const unitLabel = assetFilter === 'ALL' ? (snapshot?.nativeSymbol ?? 'ETH') : assetFilter

  return (
    <div className="space-y-4 w-full max-w-full overflow-x-hidden">
      {toastMsg && (
        <div role="status" className="fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-md border border-emerald-500/40 bg-slate-950 text-xs font-mono text-emerald-300 shadow-lg">
          {toastMsg}
        </div>
      )}

      <div className="p-4 rounded-lg border border-slate-800 bg-slate-900/60 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
            <History className="w-4 h-4 text-sky-400 shrink-0" />
            <select
              value={activeAccount?.key ?? ''}
              onChange={(e) => { setSelectedKey(e.target.value); setSelectedCounterparty(null); setVisibleLimit(HISTORY_PAGE_SIZE) }}
              aria-label="Select wallet or watchlist address"
              className="flex-1 min-w-[220px] px-3 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100"
            >
              {selectableAccounts.map((a) => (
                <option key={a.key} value={a.key}>
                  [{a.kind} · {a.chain.toUpperCase()}] {a.label} — {a.address}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isLoading || cooldownSec > 0 || !activeAccount}
              onClick={() => activeAccount && void loadHistory(activeAccount, 1, true)}
              title="Manual refresh with 2-minute minimum cooldown; stored in-memory only"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 disabled:opacity-45 rounded-md cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${isLoading ? 'animate-spin' : ''}`} />
              <span>{cooldownSec > 0 ? `Refresh (${cooldownSec}s cooldown)` : isLoading ? 'Loading…' : 'Manual Refresh'}</span>
            </button>

            <button
              type="button"
              disabled={filteredItems.length === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 rounded-md cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV ({filteredItems.length})</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 pt-2.5 border-t border-slate-800/80">
          <select value={dirFilter} onChange={(e) => setDirFilter(e.target.value as 'ALL' | 'IN' | 'OUT' | 'SELF')} aria-label="History direction filter" className="px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-200">
            <option value="ALL">Direction: All</option>
            <option value="IN">Direction: In</option>
            <option value="OUT">Direction: Out</option>
            <option value="SELF">Direction: Self</option>
          </select>

          <select value={assetFilter} onChange={(e) => setAssetFilter(e.target.value)} aria-label="Asset filter" className="px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-200">
            <option value="ALL">Asset: All</option>
            {availableAssets.map((sym) => <option key={sym} value={sym}>Asset: {sym}</option>)}
          </select>

          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} aria-label="From date" className="px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-200" />
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} aria-label="To date" className="px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-200" />

          <input type="number" min="0" step="any" value={minValue} onChange={(e) => setMinValue(e.target.value)} placeholder="Min value (0)" className="px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-200" />

          <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200 cursor-pointer select-none">
            <input type="checkbox" checked={hideFailed} onChange={(e) => setHideFailed(e.target.checked)} className="rounded border-slate-700 bg-slate-900 text-sky-400" />
            <span>Hide failed</span>
          </label>
        </div>
      </div>

      {error && <div className="p-3 rounded-md border border-rose-500/40 bg-rose-950/30 text-xs text-rose-300 font-mono">{error}</div>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-lg border border-slate-800 bg-slate-900/60">
          <div className="text-[11px] text-slate-400">Total In</div>
          <div className="text-base font-bold font-mono text-emerald-300 tabular-nums mt-0.5">+{summary.totalIn.toFixed(4)} {unitLabel}</div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-800 bg-slate-900/60">
          <div className="text-[11px] text-slate-400">Total Out</div>
          <div className="text-base font-bold font-mono text-rose-300 tabular-nums mt-0.5">-{summary.totalOut.toFixed(4)} {unitLabel}</div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-800 bg-slate-900/60">
          <div className="text-[11px] text-slate-400">Net Change</div>
          <div className={`text-base font-bold font-mono tabular-nums mt-0.5 ${summary.netChange >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
            {summary.netChange >= 0 ? '+' : ''}{summary.netChange.toFixed(4)} {unitLabel}
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-800 bg-slate-900/60">
          <div className="text-[11px] text-slate-400">First &amp; Last Activity</div>
          <div className="text-[11px] font-mono text-slate-200 mt-0.5">First: {summary.firstActivity}</div>
          <div className="text-[11px] font-mono text-slate-200">Last: {summary.lastActivity}</div>
        </div>
      </div>

      <ActivityCounterpartiesPanel
        counterparties={counterparties}
        nativeSymbol={snapshot?.nativeSymbol ?? 'ETH'}
        selectedCounterparty={selectedCounterparty}
        myAddressLabels={myAddressLabels}
        trackedAddressSet={trackedAddressSet}
        onSelectCounterparty={setSelectedCounterparty}
        onAddToWatchlist={handleAddToWatchlist}
        onCopyAddress={(addr) => { void navigator.clipboard.writeText(addr); showToast('Copied counterparty address') }}
      />

      <div className="rounded-lg border border-slate-800 bg-slate-950 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-800 bg-slate-900/70 text-xs">
          <span className="font-semibold text-slate-100">
            Merged Normal, Internal &amp; Token History ({visibleRows.length} shown of {filteredItems.length} filtered · In-Memory Cache Only)
          </span>
          <span className="font-mono text-[11px] text-slate-400">50 per page · Source: {snapshot?.source ?? 'etherscan-v2'}</span>
        </div>

        <table className="w-full table-fixed text-left text-[10px] sm:text-xs font-mono border-collapse">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400 bg-slate-950">
              <th className="py-2 px-2 w-[13%]">Time</th>
              <th className="py-2 px-2 w-[8%]">Direction</th>
              <th className="py-2 px-2 w-[26%]">Counterparty (Full 42-Char)</th>
              <th className="py-2 px-2 w-[13%] text-right">Value</th>
              <th className="py-2 px-2 w-[10%] text-right">Fee</th>
              <th className="py-2 px-2 w-[8%]">Status</th>
              <th className="py-2 px-2 w-[10%]">Method</th>
              <th className="py-2 px-2 w-[12%]">Hash</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {visibleRows.map((tx) => {
              const cpMine = myAddressLabels.get(tx.counterparty.toLowerCase())
              return (
                <tr key={tx.id} className="hover:bg-slate-900/60">
                  <td className="py-2 px-2 text-slate-300 align-top">{tx.timeFormatted}</td>
                  <td className="py-2 px-2 align-top">
                    <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                      tx.direction === 'IN' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' :
                      tx.direction === 'OUT' ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40' :
                      'bg-slate-700/50 text-slate-300 border border-slate-600'
                    }`}>
                      {tx.direction === 'IN' ? 'In' : tx.direction === 'OUT' ? 'Out' : 'Self'}
                    </span>
                  </td>
                  <td className="py-2 px-2 align-top">
                    <div className="flex items-start gap-1">
                      <span className="leading-tight break-all text-slate-200">
                        <span className="block">{tx.counterparty.slice(0, 21)}</span>
                        <span className="block">{tx.counterparty.slice(21)}</span>
                      </span>
                      <button type="button" onClick={() => { void navigator.clipboard.writeText(tx.counterparty); showToast('Copied counterparty') }} className="p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0">
                        <Copy className="w-3 h-3" />
                      </button>
                    </div>
                    {cpMine ? (
                      <span className="mt-1 inline-block px-1.5 py-0.5 rounded text-[9px] font-sans font-semibold bg-amber-500/20 text-amber-300">Mine · {cpMine}</span>
                    ) : (
                      <div className="mt-1"><LookalikeBadge address={tx.counterparty} /></div>
                    )}
                  </td>
                  <td className="py-2 px-2 text-right font-semibold text-emerald-300 tabular-nums align-top">
                    {tx.valueFormatted} <span className="text-slate-400 font-normal">{tx.symbol}</span>
                  </td>
                  <td className="py-2 px-2 text-right text-slate-400 tabular-nums align-top">{tx.feeFormatted}</td>
                  <td className="py-2 px-2 align-top">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] ${tx.status === 'success' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>
                      {tx.status === 'success' ? 'Success' : 'Failed'}
                    </span>
                  </td>
                  <td className="py-2 px-2 text-sky-300 truncate align-top" title={tx.methodName}>{tx.methodName}</td>
                  <td className="py-2 px-2 align-top">
                    <div className="flex items-center gap-1">
                      <span className="text-sky-400 truncate">{tx.hash.slice(0, 6)}…{tx.hash.slice(-4)}</span>
                      <a href={getExplorerTxUrl(activeAccount?.chain ?? 'ethereum', tx.hash)} target="_blank" rel="noopener noreferrer" className="text-slate-400 hover:text-sky-300">
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </td>
                </tr>
              )
            })}
            {visibleRows.length === 0 && (
              <tr><td colSpan={8} className="py-8 text-center text-slate-500">No history transactions match your filters.</td></tr>
            )}
          </tbody>
        </table>

        {(visibleLimit < filteredItems.length || snapshot?.hasMore) && (
          <div className="p-3 border-t border-slate-800 bg-slate-950/90 text-center">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void handleLoadMore()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md text-xs font-semibold bg-slate-900 border border-slate-700 text-sky-300 hover:bg-slate-800 cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>{isLoading ? 'Loading more…' : 'Load more (50 per page)'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
