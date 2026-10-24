// components/vault/activity-network-feed-tab.tsx — Full-width Activity transfers feed scanning last N blocks (1, 5, 10, 25; default 5) with Direction, Mine only, value/type/address filters, and Short addresses toggle (<768px)
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Flame, Radio, RefreshCw } from 'lucide-react'
import { ActivityTransferRow, type TransferRowDirection } from '@/components/vault/activity-transfer-row'
import { type ActivityBlockDepth, type ActivityTransferItem, fetchNetworkFeedSnapshot, type NetworkFeedSnapshot } from '@/lib/activity-rpc'
import { getAllChains } from '@/lib/rpc'
import { selectCustomChains, selectRpcUrls, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

const POLL_INTERVAL_MS = 12_000
const AUTO_STOP_DURATION_SEC = 300
const PAGE_SIZE = 25
const BLOCK_DEPTH_OPTIONS: ActivityBlockDepth[] = [1, 5, 10, 25]
const MIN_VALUE_PRESETS = ['0', '0.1', '1', '10', '100', 'custom'] as const
type MinValuePreset = (typeof MIN_VALUE_PRESETS)[number]
type DirectionFilter = 'all' | 'in' | 'out'

interface ActivityNetworkFeedTabProps {
  onLookupAddress?: (address: string, chain: string) => void
}

export const ActivityNetworkFeedTab = ({ onLookupAddress }: ActivityNetworkFeedTabProps): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const customChains = useWalletStore(selectCustomChains)
  const rpcUrls = useWalletStore(selectRpcUrls)
  const toggleTrackedAddress = useWalletStore((s) => s.toggleTrackedAddress)

  const [chain, setChain] = useState<string>('ethereum')
  const [blockDepth, setBlockDepth] = useState<ActivityBlockDepth>(5)
  const [minValuePreset, setMinValuePreset] = useState<MinValuePreset>('0')
  const [customMinValue, setCustomMinValue] = useState<string>('0.5')
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('all')
  const [mineOnly, setMineOnly] = useState<boolean>(false)
  const [hideContractCalls, setHideContractCalls] = useState<boolean>(false)
  const [addressContains, setAddressContains] = useState<string>('')
  const [isBelow768, setIsBelow768] = useState<boolean>(false)
  const [shortAddressesToggle, setShortAddressesToggle] = useState<boolean>(true)
  const [page, setPage] = useState<number>(1)

  const [snapshot, setSnapshot] = useState<NetworkFeedSnapshot | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const [isLive, setIsLive] = useState<boolean>(false)
  const [secondsRemaining, setSecondsRemaining] = useState<number>(AUTO_STOP_DURATION_SEC)
  const [autoStoppedNotice, setAutoStoppedNotice] = useState<string | null>(null)
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const allChains = useMemo(() => getAllChains(customChains), [customChains])

  useEffect(() => {
    const syncViewport = (): void => {
      const narrow = window.innerWidth < 768
      setIsBelow768(narrow)
    }
    syncViewport()
    window.addEventListener('resize', syncViewport)
    return () => window.removeEventListener('resize', syncViewport)
  }, [])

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

  const getRowDirection = useCallback((tx: ActivityTransferItem): TransferRowDirection => {
    const fromMine = myAddressLabels.has(tx.from.trim().toLowerCase())
    const toMine = Boolean(tx.to && myAddressLabels.has(tx.to.trim().toLowerCase()))
    if (fromMine && toMine) return 'SELF'
    if (toMine) return 'IN'
    if (fromMine) return 'OUT'
    return 'EXTERNAL'
  }, [myAddressLabels])

  const showToast = useCallback((msg: string): void => {
    setToastMsg(msg)
    setTimeout(() => setToastMsg(null), 2200)
  }, [])

  const loadFeed = useCallback(async (targetChain: string, depth: ActivityBlockDepth): Promise<void> => {
    setIsLoading(true); setError(null)
    try {
      const data = await fetchNetworkFeedSnapshot({ chain: targetChain, blockDepth: depth, userRpcMap: rpcUrls })
      setSnapshot(data)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load network feed')
    } finally { setIsLoading(false) }
  }, [rpcUrls])

  useEffect(() => { void loadFeed(chain, blockDepth) }, [chain, blockDepth, loadFeed])

  useEffect(() => {
    const handleVisibilityChange = (): void => {
      if (document.visibilityState === 'hidden' && isLive) {
        setIsLive(false)
        setAutoStoppedNotice('Live polling paused because the tab was hidden.')
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [isLive])

  useEffect(() => {
    if (!isLive) {
      if (pollTimerRef.current) { clearInterval(pollTimerRef.current); pollTimerRef.current = null }
      if (countdownTimerRef.current) { clearInterval(countdownTimerRef.current); countdownTimerRef.current = null }
      return
    }
    const startedMs = Date.now()
    setSecondsRemaining(AUTO_STOP_DURATION_SEC); setAutoStoppedNotice(null)
    pollTimerRef.current = setInterval(() => { void loadFeed(chain, blockDepth) }, POLL_INTERVAL_MS)
    countdownTimerRef.current = setInterval(() => {
      const left = AUTO_STOP_DURATION_SEC - Math.floor((Date.now() - startedMs) / 1000)
      if (left <= 0) {
        setIsLive(false); setSecondsRemaining(0)
        setAutoStoppedNotice('Live polling automatically stopped after 5 minutes.')
      } else { setSecondsRemaining(left) }
    }, 1000)
    return () => {
      if (pollTimerRef.current) { clearInterval(pollTimerRef.current); pollTimerRef.current = null }
      if (countdownTimerRef.current) { clearInterval(countdownTimerRef.current); countdownTimerRef.current = null }
    }
  }, [isLive, chain, blockDepth, loadFeed])

  const minThreshold = useMemo(() => {
    const raw = minValuePreset === 'custom' ? customMinValue : minValuePreset
    const parsed = parseFloat(raw)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
  }, [minValuePreset, customMinValue])

  const filteredTransfers = useMemo(() => {
    if (!snapshot) return []
    const q = addressContains.trim().toLowerCase()
    return snapshot.transfers.filter((tx) => {
      const dir = getRowDirection(tx)
      if (mineOnly && dir === 'EXTERNAL') return false
      if (directionFilter === 'in' && dir !== 'IN') return false
      if (directionFilter === 'out' && dir !== 'OUT') return false
      if (hideContractCalls && tx.txType === 'contract_call') return false
      if (minThreshold > 0 && tx.valueEthNumeric < minThreshold) return false
      if (q && !tx.from.toLowerCase().includes(q) && !tx.to.toLowerCase().includes(q)) return false
      return true
    })
  }, [snapshot, getRowDirection, mineOnly, directionFilter, hideContractCalls, minThreshold, addressContains])

  const totalPages = Math.max(1, Math.ceil(filteredTransfers.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageTransfers = useMemo(
    () => filteredTransfers.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredTransfers, safePage]
  )

  const formatCountdown = (sec: number): string => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
  const effectiveShortAddresses = isBelow768 && shortAddressesToggle

  const handleAddToWatchlist = (address: string): void => {
    if (!trackedAddressSet.has(address.trim().toLowerCase())) {
      toggleTrackedAddress({
        address, label: `Feed ${address.slice(0, 6)}`, chain,
        derivationPath: 'watch:ActivityFeed', derivationIndex: 0, sourceWalletId: 'activity-feed',
      })
    }
    showToast(`Added ${address.slice(0, 8)}… to Watchlist`)
  }

  return (
    <div className="space-y-4 w-full max-w-full overflow-x-hidden">
      {toastMsg && (
        <div role="status" className="fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-md border border-emerald-500/40 bg-slate-950 text-xs font-mono text-emerald-300 shadow-lg">
          {toastMsg}
        </div>
      )}

      <div className="p-3.5 sm:p-4 rounded-lg border border-slate-800 bg-slate-900/60 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <select value={chain} onChange={(e) => { setChain(e.target.value); setPage(1) }} aria-label="Select chain" className="px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-100">
              {allChains.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>)}
            </select>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-300">
              <span>Blocks:</span>
              <select
                value={blockDepth}
                onChange={(e) => { setBlockDepth(Number(e.target.value) as ActivityBlockDepth); setPage(1) }}
                aria-label="Scan last N blocks"
                className="bg-transparent font-mono font-semibold text-sky-400 focus:outline-none cursor-pointer"
              >
                {BLOCK_DEPTH_OPTIONS.map((n) => <option key={n} value={n} className="bg-slate-950 text-slate-100">Last {n}</option>)}
              </select>
            </label>

            <button
              type="button" disabled={isLoading} onClick={() => void loadFeed(chain, blockDepth)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-200 bg-slate-950 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 rounded-md cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${isLoading ? 'animate-spin' : ''}`} />
              <span>{isLoading ? 'Scanning...' : 'Refresh'}</span>
            </button>

            <button
              type="button" onClick={() => setIsLive((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer ${
                isLive ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50' : 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              <Radio className={`w-3.5 h-3.5 ${isLive ? 'text-emerald-400 animate-pulse' : 'text-slate-500'}`} />
              <span>{isLive ? `Live ON (12s · ${formatCountdown(secondsRemaining)})` : 'Live Poll (12s · 5m cap)'}</span>
            </button>

            <label
              title="Short addresses is ON only below 768 px; above 768 px full 42-char addresses always display on two lines"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md border select-none ${
                isBelow768 ? 'bg-slate-950 border-slate-700 text-slate-200 cursor-pointer' : 'bg-slate-950/50 border-slate-800/60 text-slate-500'
              }`}
            >
              <input
                type="checkbox"
                checked={effectiveShortAddresses}
                disabled={!isBelow768}
                onChange={(e) => setShortAddressesToggle(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 text-sky-400"
              />
              <span>Short addresses (&lt;768px)</span>
            </label>
          </div>

          <div className="text-[11px] sm:text-xs font-mono text-slate-400 flex flex-wrap items-center gap-2">
            {autoStoppedNotice && <span className="text-amber-300">{autoStoppedNotice}</span>}
            {snapshot && (
              <span className="truncate max-w-full">
                Endpoint: <strong className="text-slate-200">{snapshot.endpointUsed}</strong> · Head <strong className="text-sky-400">#{snapshot.newestBlockNumber}</strong> · Requests/refresh: <strong className="text-emerald-400">{snapshot.requestCount}</strong>
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 pt-2.5 border-t border-slate-800/80">
          <select
            value={directionFilter}
            onChange={(e) => { setDirectionFilter(e.target.value as DirectionFilter); setPage(1) }}
            aria-label="Direction filter"
            className="px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200 font-mono"
          >
            <option value="all">Direction: All</option>
            <option value="in">Direction: In</option>
            <option value="out">Direction: Out</option>
          </select>

          <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200 cursor-pointer select-none">
            <input
              type="checkbox" checked={mineOnly}
              onChange={(e) => { setMineOnly(e.target.checked); setPage(1) }}
              className="rounded border-slate-700 bg-slate-900 text-emerald-400 cursor-pointer"
            />
            <span>Mine only</span>
          </label>

          <div className="flex items-center gap-1.5">
            <select
              value={minValuePreset}
              onChange={(e) => { setMinValuePreset(e.target.value as MinValuePreset); setPage(1) }}
              aria-label="Minimum value filter"
              className="flex-1 px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200 font-mono"
            >
              <option value="0">Min: Any (0 {snapshot?.symbol ?? 'ETH'})</option>
              <option value="0.1">Min: ≥ 0.1 {snapshot?.symbol ?? 'ETH'}</option>
              <option value="1">Min: ≥ 1 {snapshot?.symbol ?? 'ETH'}</option>
              <option value="10">Min: ≥ 10 {snapshot?.symbol ?? 'ETH'}</option>
              <option value="100">Min: ≥ 100 {snapshot?.symbol ?? 'ETH'}</option>
              <option value="custom">Min: Custom…</option>
            </select>
            {minValuePreset === 'custom' && (
              <input
                type="number" min="0" step="any" value={customMinValue}
                onChange={(e) => { setCustomMinValue(e.target.value); setPage(1) }}
                placeholder="0.5"
                className="w-16 px-2 py-1.5 text-xs font-mono bg-slate-950 border border-sky-500/60 rounded-md text-slate-100"
              />
            )}
          </div>

          <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200 cursor-pointer select-none">
            <input
              type="checkbox" checked={hideContractCalls}
              onChange={(e) => { setHideContractCalls(e.target.checked); setPage(1) }}
              className="rounded border-slate-700 bg-slate-900 text-sky-400 cursor-pointer"
            />
            <span>Hide contract calls</span>
          </label>

          <input
            type="search" value={addressContains}
            onChange={(e) => { setAddressContains(e.target.value); setPage(1) }}
            placeholder="Address contains (0x...)"
            className="lg:col-span-2 px-3 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-200 focus:outline-none focus:border-sky-500"
          />
        </div>
      </div>

      {error && <div className="p-3 rounded-md border border-rose-500/40 bg-rose-950/30 text-xs text-rose-300 font-mono">{error}</div>}

      {snapshot && (
        <div className="rounded-lg border border-slate-800 bg-slate-950 w-full overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2.5 border-b border-slate-800 bg-slate-900/70 text-xs">
            <div className="flex items-center gap-2 font-semibold text-slate-100">
              <Flame className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Transfers Across Last {snapshot.scannedBlockCount} Block{snapshot.scannedBlockCount === 1 ? '' : 's'} (Full 42-Char Addresses · Sorted by Value High → Low)</span>
            </div>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              Showing {filteredTransfers.length} of {snapshot.transfers.length} in-memory txs
            </span>
          </div>

          <table className="w-full table-fixed text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-[10px] sm:text-xs font-mono text-slate-400 bg-slate-950">
                <th className="py-2 px-1.5 sm:px-2 w-[8%]">Age</th>
                <th className="py-2 px-1.5 sm:px-2 w-[13%]">Hash</th>
                <th className="py-2 px-1.5 sm:px-2 w-[9%]">Direction</th>
                <th className="py-2 px-1.5 sm:px-2 w-[21%]">From</th>
                <th className="py-2 px-1.5 sm:px-2 w-[21%]">To</th>
                <th className="py-2 px-1.5 sm:px-2 w-[10%] text-right">Value</th>
                <th className="py-2 px-1.5 sm:px-2 w-[10%]">Type</th>
                <th className="py-2 px-1.5 sm:px-2 w-[8%] text-right">Gas price</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {pageTransfers.map((tx) => {
                const fromNorm = tx.from.trim().toLowerCase()
                const toNorm = tx.to.trim().toLowerCase()
                return (
                  <ActivityTransferRow
                    key={tx.hash}
                    tx={tx}
                    chain={chain}
                    direction={getRowDirection(tx)}
                    fromMineLabel={myAddressLabels.get(fromNorm) ?? null}
                    toMineLabel={toNorm ? (myAddressLabels.get(toNorm) ?? null) : null}
                    isFromTracked={trackedAddressSet.has(fromNorm)}
                    isToTracked={Boolean(toNorm && trackedAddressSet.has(toNorm))}
                    shortAddressesOnNarrow={effectiveShortAddresses}
                    onCopyText={(txt, lbl) => { void navigator.clipboard.writeText(txt); showToast(`Copied ${lbl}`) }}
                    onAddToWatchlist={(addr) => handleAddToWatchlist(addr)}
                    onLookupAddress={(addr) => onLookupAddress?.(addr, chain)}
                  />
                )
              })}
              {pageTransfers.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-xs font-mono text-slate-500">
                    No transfers match your current block depth and filter settings.
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2.5 border-t border-slate-800 bg-slate-950/80 text-xs text-slate-400 font-mono">
            <span>
              Page <strong className="text-slate-200">{safePage}</strong> of <strong className="text-slate-200">{totalPages}</strong> ({PAGE_SIZE}/page)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 border border-slate-800 text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" /><span>Prev</span>
              </button>
              <button
                type="button" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 border border-slate-800 text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                <span>Next</span><ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
