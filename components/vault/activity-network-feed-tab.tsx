// components/vault/activity-network-feed-tab.tsx — Activity network feed scanning last N blocks with Select All, 50/page pagination, type filter, batch resolution, and AI Explain modal
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Copy, Loader2 } from 'lucide-react'
import { SortableColumnHeader, useSortableTable, type SortableColumnDef } from '@/components/ui/sortable-table'
import { ActivityFeedControls, type AddressTypeFilter, type DirectionFilter } from '@/components/vault/activity-feed-controls'
import { ActivityTransferRow } from '@/components/vault/activity-transfer-row'
import { AiExplainModal, type AiExplainTarget } from '@/components/vault/ai-explain-modal'
import { classifyBatch, matchesAddressTypeFilter, subscribeAddressTypes } from '@/lib/address-type'
import { fetchNetworkFeedSnapshot, validateActivityBlockDepth, type ActivityBlockDepth, type ActivityTransferItem, type NetworkFeedSnapshot } from '@/lib/activity-rpc'
import { getEvmRegistryChains } from '@/lib/chains/registry'
import { getKnownAddressLabel } from '@/lib/known-labels'
import { parseSortParam, serializeSortParam } from '@/lib/sortable-table'
import { selectCustomChains, selectRpcUrls, selectTrackedAddresses, selectWallets, useWalletStore } from '@/store/wallets'

const POLL_INTERVAL_MS = 12_000, AUTO_STOP_SEC = 300, PAGE_SIZE = 50
type FeedSortCol = 'time' | 'hash' | 'dir' | 'from' | 'to' | 'value' | 'type' | 'gwei'
const FEED_SORT_COLS: readonly FeedSortCol[] = ['time', 'hash', 'dir', 'from', 'to', 'value', 'type', 'gwei']

export const ActivityNetworkFeedTab = ({
  onLookupAddress,
  sortParam,
  onSortParamChange,
}: {
  onLookupAddress?: (addr: string, chain: string) => void
  sortParam?: string
  onSortParamChange?: (next: string) => void
}): React.ReactElement => {
  const wallets = useWalletStore(selectWallets), trackedAddresses = useWalletStore(selectTrackedAddresses)
  const customChains = useWalletStore(selectCustomChains), userRpcMap = useWalletStore(selectRpcUrls)
  const toggleTracked = useWalletStore((s) => s.toggleTrackedAddress)

  const [chain, setChain] = useState<string>('ethereum'), [blockDepth, setBlockDepth] = useState<ActivityBlockDepth>(5)
  const [direction, setDirection] = useState<DirectionFilter>('all'), [typeFilter, setTypeFilter] = useState<AddressTypeFilter>('all')
  const [mineOnly, setMineOnly] = useState<boolean>(false), [hideCalls, setHideCalls] = useState<boolean>(false), [page, setPage] = useState<number>(1)
  const [snapshot, setSnapshot] = useState<NetworkFeedSnapshot | null>(null), [isLoading, setIsLoading] = useState<boolean>(false)
  const [isCheckingTypes, setIsCheckingTypes] = useState<boolean>(false), [isLive, setIsLive] = useState<boolean>(false)
  const [secRemaining, setSecRemaining] = useState<number>(AUTO_STOP_SEC), [explainTarget, setExplainTarget] = useState<AiExplainTarget | null>(null)
  const [typeTick, setTypeTick] = useState<number>(0), [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const allChains = useMemo(() => getEvmRegistryChains(customChains), [customChains])
  const currentChain = useMemo(() => allChains.find((c) => c.id === chain) ?? allChains[0], [allChains, chain])
  const myMap = useMemo(() => new Map([...wallets, ...trackedAddresses].map((w) => [w.address.toLowerCase(), w.label])), [wallets, trackedAddresses])

  useEffect(() => subscribeAddressTypes(() => setTypeTick((t) => t + 1)), [])

  const loadFeed = useCallback(async (): Promise<void> => {
    setIsLoading(true)
    try {
      const validatedDepth: ActivityBlockDepth = validateActivityBlockDepth(blockDepth)
      const snap = await fetchNetworkFeedSnapshot({ chain, blockDepth: validatedDepth, userRpcMap })
      setSnapshot(snap); setPage(1)
    } finally { setIsLoading(false) }
  }, [chain, blockDepth, userRpcMap])

  useEffect(() => { void loadFeed() }, [loadFeed])

  useEffect(() => {
    if (!isLive) { if (timerRef.current) clearInterval(timerRef.current); return }
    setSecRemaining(AUTO_STOP_SEC)
    timerRef.current = setInterval(() => {
      setSecRemaining((prev) => { if (prev <= 1) { setIsLive(false); return 0 }; return prev - 1 })
      void loadFeed()
    }, POLL_INTERVAL_MS)
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [isLive, loadFeed])

  const filteredTxs = useMemo(() => {
    void typeTick
    if (!snapshot) return []
    return snapshot.transfers.filter((tx) => {
      if (hideCalls && tx.txType !== 'eth_transfer') return false
      const fromMine = myMap.has(tx.from.toLowerCase()), toMine = tx.to ? myMap.has(tx.to.toLowerCase()) : false
      if (mineOnly && !fromMine && !toMine) return false
      if (direction === 'in' && !toMine) return false
      if (direction === 'out' && !fromMine) return false
      if (typeFilter !== 'all') {
        if (typeFilter === 'labeled') {
          if (!getKnownAddressLabel(tx.from) && !(tx.to && getKnownAddressLabel(tx.to))) return false
        } else {
          const fromMatch = matchesAddressTypeFilter(tx.from, chain, typeFilter)
          const toMatch = tx.to ? matchesAddressTypeFilter(tx.to, chain, typeFilter) : false
          if (!fromMatch && !toMatch) return false
        }
      }
      return true
    })
  }, [snapshot, hideCalls, myMap, mineOnly, direction, typeFilter, chain, typeTick])

  const resolveDirLabel = useCallback((tx: ActivityTransferItem): string => {
    const f = myMap.has(tx.from.toLowerCase()), t = Boolean(tx.to && myMap.has(tx.to.toLowerCase()))
    return f ? (t ? 'SELF' : 'OUT') : t ? 'IN' : 'EXTERNAL'
  }, [myMap])

  const feedColumns = useMemo<ReadonlyArray<SortableColumnDef<ActivityTransferItem, FeedSortCol>>>(() => [
    { key: 'time', kind: 'number', defaultDirection: 'desc', getValue: (tx) => tx.timestampSec || tx.blockNumber },
    { key: 'hash', kind: 'address', defaultDirection: 'asc', getValue: (tx) => tx.hash },
    { key: 'dir', kind: 'string', defaultDirection: 'asc', getValue: (tx) => resolveDirLabel(tx) },
    { key: 'from', kind: 'address', defaultDirection: 'asc', getValue: (tx) => tx.from },
    { key: 'to', kind: 'address', defaultDirection: 'asc', getValue: (tx) => tx.to ?? '' },
    { key: 'value', kind: 'number', defaultDirection: 'desc', getValue: (tx) => tx.valueEthNumeric },
    { key: 'type', kind: 'string', defaultDirection: 'asc', getValue: (tx) => tx.txType },
    { key: 'gwei', kind: 'number', defaultDirection: 'desc', getValue: (tx) => tx.gasPriceGwei },
  ], [resolveDirLabel])

  const externalSort = useMemo(() => sortParam ? parseSortParam(sortParam, FEED_SORT_COLS, { column: 'time', direction: 'desc' }) : undefined, [sortParam])
  const { sortedRows: sortedTxs, sort: activeSort, toggleSort } = useSortableTable({
    rows: filteredTxs,
    columns: feedColumns,
    defaultSort: { column: 'time', direction: 'desc' },
    externalSort,
    onSortChange: (next) => { onSortParamChange?.(serializeSortParam(next)); setPage(1) },
  })

  const totalPages = Math.max(1, Math.ceil(sortedTxs.length / PAGE_SIZE)), safePage = Math.min(page, totalPages)
  const pageTxs = useMemo(() => sortedTxs.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [sortedTxs, safePage])
  const txKey = (tx: ActivityTransferItem): string => `${tx.hash}-${tx.from}-${tx.to}`
  const allPageSelected = pageTxs.length > 0 && pageTxs.every((tx) => selectedKeys.has(txKey(tx)))
  const allFilteredSelected = sortedTxs.length > 0 && sortedTxs.every((tx) => selectedKeys.has(txKey(tx)))

  const handleCheckVisibleTypes = async (): Promise<void> => {
    setIsCheckingTypes(true)
    try {
      const addrs = pageTxs.flatMap((t) => [t.from, ...(t.to ? [t.to] : [])])
      await classifyBatch(addrs, chain, { max: 50, userRpcMap })
    } finally { setIsCheckingTypes(false) }
  }

  return (
    <div className="space-y-4">
      <ActivityFeedControls
        chains={allChains} selectedChain={chain} onSelectChain={setChain} currentChainEntry={currentChain}
        blockDepth={blockDepth} onSelectBlockDepth={(nextDepth) => setBlockDepth(validateActivityBlockDepth(nextDepth))}
        directionFilter={direction} onSelectDirection={setDirection} typeFilter={typeFilter} onSelectTypeFilter={setTypeFilter}
        mineOnly={mineOnly} onToggleMineOnly={setMineOnly} hideContractCalls={hideCalls} onToggleHideContractCalls={setHideCalls}
        isLive={isLive} onToggleLive={() => setIsLive((v) => !v)} secondsRemaining={secRemaining}
        onCheckVisibleTypes={() => void handleCheckVisibleTypes()} isCheckingTypes={isCheckingTypes}
      />

      {sortedTxs.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/60 text-xs">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-slate-300 tabular-nums">{selectedKeys.size} selected</span>
            <button type="button" onClick={() => setSelectedKeys(allFilteredSelected ? new Set() : new Set(sortedTxs.map(txKey)))} className="text-sky-400 hover:text-sky-300 underline underline-offset-2 font-medium cursor-pointer">
              {allFilteredSelected ? `Deselect all (${selectedKeys.size})` : `Select all (${sortedTxs.length})`}
            </button>
          </div>
          {selectedKeys.size > 0 && (
            <button type="button" onClick={() => void navigator.clipboard.writeText(sortedTxs.filter((t) => selectedKeys.has(txKey(t))).map((t) => t.hash).join('\n'))} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200 hover:bg-slate-800 cursor-pointer">
              <Copy className="w-3 h-3 text-sky-400" /><span>Copy selected hashes ({selectedKeys.size})</span>
            </button>
          )}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/40">
        <table className="w-full text-left border-collapse min-w-[700px]">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400 bg-slate-900/80">
              <th className="py-2.5 px-1.5 sm:px-2 w-7">
                <input type="checkbox" aria-label="Select all transfers on page" checked={allPageSelected} onChange={() => setSelectedKeys((prev) => { const n = new Set(prev); for (const t of pageTxs) { const k = txKey(t); if (allPageSelected) n.delete(k); else n.add(k) }; return n })} title="Select all rows on this page" className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
              </th>
              <SortableColumnHeader column="time" label="Age" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2" />
              <SortableColumnHeader column="hash" label="Tx Hash" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2" />
              <SortableColumnHeader column="dir" label="Dir" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2" />
              <SortableColumnHeader column="from" label="From" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2" />
              <SortableColumnHeader column="to" label="To" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2" />
              <SortableColumnHeader column="value" label="Value" align="right" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2" />
              <SortableColumnHeader column="type" label="Type" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2" />
              <SortableColumnHeader column="gwei" label="Gwei" align="right" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {isLoading && !snapshot ? (
              <tr><td colSpan={9} className="py-8 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-sky-400" />Scanning blocks...</td></tr>
            ) : pageTxs.length === 0 ? (
              <tr><td colSpan={9} className="py-8 text-center text-slate-400">No transfers match current filters.</td></tr>
            ) : (
              pageTxs.map((tx) => {
                const k = txKey(tx)
                return (
                  <ActivityTransferRow
                    key={k} tx={tx} chain={chain}
                    direction={myMap.has(tx.from.toLowerCase()) ? (tx.to && myMap.has(tx.to.toLowerCase()) ? 'SELF' : 'OUT') : (tx.to && myMap.has(tx.to.toLowerCase()) ? 'IN' : 'EXTERNAL')}
                    fromMineLabel={myMap.get(tx.from.toLowerCase()) ?? null}
                    toMineLabel={tx.to ? myMap.get(tx.to.toLowerCase()) ?? null : null}
                    isFromTracked={trackedAddresses.some((t) => t.address.toLowerCase() === tx.from.toLowerCase())}
                    isToTracked={Boolean(tx.to && trackedAddresses.some((t) => t.address.toLowerCase() === tx.to!.toLowerCase()))}
                    shortAddressesOnNarrow={true} selected={selectedKeys.has(k)}
                    onToggleSelect={() => setSelectedKeys((prev) => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n })}
                    onCopyText={(txt) => void navigator.clipboard.writeText(txt)}
                    onAddToWatchlist={(addr) => toggleTracked({ address: addr, chain, label: `Feed ${addr.slice(0, 6)}`, derivationPath: 'watch:Feed' })}
                    onLookupAddress={(addr) => onLookupAddress?.(addr, chain)}
                    onExplain={setExplainTarget}
                  />
                )
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-400 px-1">
        <span>Page {safePage} of {totalPages} ({filteredTxs.length} transfers · {PAGE_SIZE}/page)</span>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={safePage <= 1} className="p-1 rounded bg-slate-800 text-slate-200 disabled:opacity-40 cursor-pointer"><ChevronLeft className="w-4 h-4" /></button>
          <button type="button" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={safePage >= totalPages} className="p-1 rounded bg-slate-800 text-slate-200 disabled:opacity-40 cursor-pointer"><ChevronRight className="w-4 h-4" /></button>
        </div>
      </div>

      <AiExplainModal target={explainTarget} onClose={() => setExplainTarget(null)} />
    </div>
  )
}
