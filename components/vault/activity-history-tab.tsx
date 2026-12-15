// components/vault/activity-history-tab.tsx — Account transaction history with Bitcoin + EVM chain selector, address-centric From/To selection, and AI history summary
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertCircle, Bot, CheckCircle2, ExternalLink, Loader2, RefreshCw } from 'lucide-react'
import { Eip8117Address } from '@/components/ui/eip8117-address'
import { SortableColumnHeader, useSortableTable, type SortableColumnDef } from '@/components/ui/sortable-table'
import { ActivityAddressSelectionBar, type SelectedActivityAddressContext } from '@/components/vault/activity-address-selection-bar'
import { ActivityCapabilityBadges } from '@/components/vault/activity-capability-badges'
import { ActivityTypeBadge } from '@/components/vault/activity-type-badge'
import { AiExplainModal, type AiExplainTarget } from '@/components/vault/ai-explain-modal'
import { LookalikeBadge } from '@/components/vault/lookalike-badge'
import { PickFromWallets } from '@/components/vault/pick-from-wallets'
import { classifyBatch, isActionableChainAddress, matchesAddressTypeFilter, subscribeAddressTypes, type AddressTypeFilterOption } from '@/lib/address-type'
import { fetchAccountTransactions, type HistoryTransactionItem } from '@/lib/activity-history'
import { getActivityCapableChains } from '@/lib/chains/registry'
import { parseSortParam, serializeSortParam } from '@/lib/sortable-table'
import { selectCustomChains, selectRpcUrls, selectWallets, useWalletStore } from '@/store/wallets'

type HistorySortCol = 'time' | 'hash' | 'from' | 'to' | 'value'
const HISTORY_SORT_COLS: readonly HistorySortCol[] = ['time', 'hash', 'from', 'to', 'value']
const parseFilterOption = (v: string): AddressTypeFilterOption =>
  v === 'eoa' || v === 'contract' || v === 'btc-address' || v === 'unknown' || v === 'not-checked' ? v : 'all'

interface ActivityHistoryTabProps {
  initialAddress?: string
  initialChain?: string
  sortParam?: string
  onSortParamChange?: (next: string) => void
  onAddressChainChange?: (address: string, chain: string) => void
}

export const ActivityHistoryTab = ({
  initialAddress, initialChain, sortParam, onSortParamChange, onAddressChainChange,
}: ActivityHistoryTabProps = {}): React.ReactElement => {
  const wallets = useWalletStore(selectWallets), customChains = useWalletStore(selectCustomChains), rpcUrls = useWalletStore(selectRpcUrls)

  const [selectedChain, setSelectedChain] = useState<string>(initialChain ?? 'ethereum')
  const [selectedAddress, setSelectedAddress] = useState<string>(initialAddress ?? '')
  const [historyTxs, setHistoryTxs] = useState<HistoryTransactionItem[]>([]), [typeFilter, setTypeFilter] = useState<AddressTypeFilterOption>('all')
  const [loading, setLoading] = useState<boolean>(false), [checkingTypes, setCheckingTypes] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null), [explainTarget, setExplainTarget] = useState<AiExplainTarget | null>(null)
  const [typeTick, setTypeTick] = useState<number>(0)
  const [selectedHashes, setSelectedHashes] = useState<Set<string>>(() => new Set())
  const [selectedFromHashes, setSelectedFromHashes] = useState<Set<string>>(() => new Set())
  const [selectedToHashes, setSelectedToHashes] = useState<Set<string>>(() => new Set())

  useEffect(() => subscribeAddressTypes(() => setTypeTick((t) => t + 1)), [])
  useEffect(() => {
    if (initialAddress) setSelectedAddress(initialAddress)
    if (initialChain) setSelectedChain(initialChain)
  }, [initialAddress, initialChain])

  const allChains = useMemo(() => getActivityCapableChains(customChains), [customChains])
  const chainEntry = useMemo(() => allChains.find((c) => c.id === selectedChain) ?? allChains[0], [allChains, selectedChain])
  const chainWallets = useMemo(() => wallets.filter((w) => w.chain === selectedChain || (chainEntry?.family === 'evm' && (!w.chainFamily || w.chainFamily === 'evm'))), [wallets, selectedChain, chainEntry])

  useEffect(() => {
    if (chainWallets.length > 0 && !selectedAddress) setSelectedAddress(chainWallets[0].address)
  }, [chainWallets, selectedAddress])

  const loadHistory = useCallback(async (): Promise<void> => {
    if (!selectedAddress || !chainEntry.capabilities?.history) return
    setLoading(true); setError(null)
    try {
      const items = await fetchAccountTransactions(selectedChain, selectedAddress)
      setHistoryTxs(items); setSelectedHashes(new Set()); setSelectedFromHashes(new Set()); setSelectedToHashes(new Set())
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch history')
    } finally { setLoading(false) }
  }, [selectedAddress, selectedChain, chainEntry])

  useEffect(() => {
    if (selectedAddress && chainEntry.capabilities?.history) void loadHistory()
  }, [selectedAddress, selectedChain, chainEntry, loadHistory])

  const visibleTxs = useMemo(() => {
    void typeTick
    if (typeFilter === 'all') return historyTxs
    return historyTxs.filter((tx) => matchesAddressTypeFilter(tx.from, selectedChain, typeFilter) || (tx.to ? matchesAddressTypeFilter(tx.to, selectedChain, typeFilter) : false))
  }, [historyTxs, typeFilter, selectedChain, typeTick])

  const historyColumns = useMemo<ReadonlyArray<SortableColumnDef<HistoryTransactionItem, HistorySortCol>>>(() => [
    { key: 'time', kind: 'number', defaultDirection: 'desc', getValue: (tx) => Number(tx.timestampSec) || Number(tx.blockNumber) || 0 },
    { key: 'hash', kind: 'address', defaultDirection: 'asc', getValue: (tx) => tx.hash },
    { key: 'from', kind: 'address', defaultDirection: 'asc', getValue: (tx) => tx.from },
    { key: 'to', kind: 'address', defaultDirection: 'asc', getValue: (tx) => tx.to ?? '' },
    { key: 'value', kind: 'number', defaultDirection: 'desc', getValue: (tx) => tx.formattedValue },
  ], [])

  const externalSort = useMemo(() => sortParam ? parseSortParam(sortParam, HISTORY_SORT_COLS, { column: 'time', direction: 'desc' }) : undefined, [sortParam])
  const { sortedRows: sortedTxs, sort: activeSort, toggleSort } = useSortableTable({
    rows: visibleTxs, columns: historyColumns, defaultSort: { column: 'time', direction: 'desc' }, externalSort,
    onSortChange: (next) => onSortParamChange?.(serializeSortParam(next)),
  })

  const fromRows = useMemo(() => sortedTxs.filter((tx) => isActionableChainAddress(tx.from, selectedChain)), [sortedTxs, selectedChain])
  const toRows = useMemo(() => sortedTxs.filter((tx) => Boolean(tx.to && isActionableChainAddress(tx.to, selectedChain))), [sortedTxs, selectedChain])
  const allTxSelected = sortedTxs.length > 0 && sortedTxs.every((tx) => selectedHashes.has(tx.hash))
  const allFromSelected = fromRows.length > 0 && fromRows.every((tx) => selectedFromHashes.has(tx.hash))
  const allToSelected = toRows.length > 0 && toRows.every((tx) => selectedToHashes.has(tx.hash))

  const selectedAddressContexts = useMemo<SelectedActivityAddressContext[]>(() => {
    const out: SelectedActivityAddressContext[] = []
    for (const tx of sortedTxs) {
      const blockNum = Number(tx.blockNumber) || 0
      const tsIso = Number(tx.timestampSec) > 0 ? new Date(Number(tx.timestampSec) * 1000).toISOString() : new Date().toISOString()
      if (selectedFromHashes.has(tx.hash) && isActionableChainAddress(tx.from, selectedChain)) {
        out.push({ address: tx.from, role: 'from', seenIn: { hash: tx.hash, block: blockNum, time: tsIso, value: tx.formattedValue, symbol: chainEntry.symbol, direction: 'Out', counterparty: tx.to ?? 'Contract Creation', gasPrice: '—', source: 'Activity' } })
      }
      if (selectedToHashes.has(tx.hash) && tx.to && isActionableChainAddress(tx.to, selectedChain)) {
        out.push({ address: tx.to, role: 'to', seenIn: { hash: tx.hash, block: blockNum, time: tsIso, value: tx.formattedValue, symbol: chainEntry.symbol, direction: 'In', counterparty: tx.from, gasPrice: '—', source: 'Activity' } })
      }
    }
    return out
  }, [sortedTxs, selectedFromHashes, selectedToHashes, selectedChain, chainEntry.symbol])

  const selectedTxHashes = useMemo(() => sortedTxs.filter((tx) => selectedHashes.has(tx.hash)).map((tx) => tx.hash), [sortedTxs, selectedHashes])

  const handleCheckVisibleTypes = async (): Promise<void> => {
    if (checkingTypes || sortedTxs.length === 0) return
    setCheckingTypes(true)
    try {
      const addrs = sortedTxs.slice(0, 50).flatMap((tx) => [tx.from, ...(tx.to ? [tx.to] : [])]).filter((a) => isActionableChainAddress(a, selectedChain))
      await classifyBatch(addrs, selectedChain, { max: 50, userRpcMap: rpcUrls })
    } finally { setCheckingTypes(false) }
  }

  if (!chainEntry.capabilities?.history) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 bg-slate-900/60 border border-slate-800 rounded-xl p-3.5">
          <label className="text-xs font-medium text-slate-300">Chain:</label>
          <select value={selectedChain} onChange={(e) => setSelectedChain(e.target.value)} className="bg-slate-950 border border-slate-700 text-slate-200 text-base sm:text-xs rounded-md px-2.5 py-2 sm:py-1.5">
            {allChains.map((c) => (<option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>))}
          </select>
          <ActivityCapabilityBadges capabilities={chainEntry.capabilities} />
        </div>
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-6 text-center space-y-2">
          <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
          <h3 className="text-sm font-semibold text-amber-200">History unavailable on this chain (no explorer API configured)</h3>
          <p className="text-xs text-amber-300/80 max-w-md mx-auto">This chain operates in RPC-only mode. Live block feed and balance lookups remain available, but indexed transaction history requires an Explorer API key in Settings.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/60 border border-slate-800 rounded-xl p-3.5">
        <div className="flex items-center gap-2.5 flex-wrap w-full sm:w-auto">
          <label className="text-xs font-medium text-slate-300">Chain:</label>
          <select value={selectedChain} onChange={(e) => setSelectedChain(e.target.value)} className="bg-slate-950 border border-slate-700 text-slate-200 text-base sm:text-xs rounded-md px-2.5 py-2 sm:py-1.5">
            {allChains.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>)}
          </select>
          <ActivityCapabilityBadges capabilities={chainEntry.capabilities} />
          <label className="text-xs font-medium text-slate-300">Address:</label>
          <input
            type="text" placeholder={selectedChain === 'bitcoin' ? 'Enter bc1q... / 1... / 3...' : 'Enter address 0x...'} value={selectedAddress}
            onChange={(e) => { const next = e.target.value.trim(); setSelectedAddress(next); onAddressChainChange?.(next, selectedChain) }}
            className="bg-slate-950 border border-slate-700 text-slate-200 text-base sm:text-xs rounded-md px-2.5 py-2 sm:py-1.5 font-mono w-full sm:w-56"
          />
          <PickFromWallets
            inline
            value={selectedAddress} chainFilter={selectedChain}
            onSelect={(w) => {
              setSelectedAddress(w.address)
              const nextChain = allChains.some((c) => c.id === w.chain) ? w.chain : selectedChain
              setSelectedChain(nextChain); onAddressChainChange?.(w.address, nextChain)
            }}
          />
          <select value={typeFilter} onChange={(e) => setTypeFilter(parseFilterOption(e.target.value))} aria-label="Filter history by address type" className="bg-slate-950 border border-slate-700 text-slate-200 text-base sm:text-xs rounded-md px-2.5 py-2 sm:py-1.5">
            <option value="all">Type: All</option><option value="eoa">EOA only</option><option value="contract">Contract only</option><option value="btc-address">Address (BTC)</option><option value="not-checked">Type not checked</option><option value="unknown">Unknown</option>
          </select>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" onClick={() => void handleCheckVisibleTypes()} disabled={checkingTypes || sortedTxs.length === 0} title="Batch classify visible addresses (max 50 per click)" className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer disabled:opacity-50">
            {checkingTypes ? <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" /> : <CheckCircle2 className="w-3.5 h-3.5 text-sky-400" />}
            <span>Check visible types (max 50)</span>
          </button>
          <button type="button" onClick={() => void loadHistory()} disabled={loading || !selectedAddress} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer disabled:opacity-50">
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}<span>Refresh</span>
          </button>
          {historyTxs.length > 0 && (
            <button type="button" onClick={() => setExplainTarget({ type: 'history', title: `History Summary for ${selectedAddress.slice(0, 8)}…`, payload: { address: selectedAddress, chain: selectedChain, txs: historyTxs.slice(0, 15) } })} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 hover:bg-cyan-500/30 cursor-pointer">
              <Bot className="w-3.5 h-3.5 text-cyan-400" /><span>Summarize history</span>
            </button>
          )}
        </div>
      </div>

      {error && <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 p-3 rounded-lg">{error}</div>}

      {sortedTxs.length > 0 && (
        <ActivityAddressSelectionBar
          chain={selectedChain} fromSelectedCount={selectedFromHashes.size} toSelectedCount={selectedToHashes.size}
          totalFromAvailable={fromRows.length} totalToAvailable={toRows.length} selectedAddressContexts={selectedAddressContexts}
          onSelectAllFrom={() => setSelectedFromHashes(allFromSelected ? new Set() : new Set(fromRows.map((t) => t.hash)))}
          onSelectAllTo={() => setSelectedToHashes(allToSelected ? new Set() : new Set(toRows.map((t) => t.hash)))}
          onClearAddresses={() => { setSelectedFromHashes(new Set()); setSelectedToHashes(new Set()) }}
          selectedTxHashes={selectedTxHashes} totalTxAvailable={sortedTxs.length}
          onSelectAllTxHashes={() => setSelectedHashes(allTxSelected ? new Set() : new Set(sortedTxs.map((t) => t.hash)))}
          onClearTxHashes={() => setSelectedHashes(new Set())}
        />
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/40">
        <table className="w-full text-left border-collapse min-w-[700px]">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400 bg-slate-900/80">
              <th className="py-2.5 px-2.5 w-8">
                <input type="checkbox" checked={allTxSelected} onChange={() => setSelectedHashes(allTxSelected ? new Set() : new Set(sortedTxs.map((tx) => tx.hash)))} aria-label="Select all history transactions" className="rounded border-slate-700 bg-slate-950 text-sky-500 cursor-pointer" />
              </th>
              <SortableColumnHeader column="time" label="Block / Age" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2" />
              <SortableColumnHeader column="hash" label="Tx Hash" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2" />
              <SortableColumnHeader column="from" label="From" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2" />
              <SortableColumnHeader column="to" label="To" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2" />
              <SortableColumnHeader column="value" label={`Value (${chainEntry.symbol})`} align="right" activeSort={activeSort} onToggleSort={toggleSort} className="py-2.5 px-2" />
              <th className="py-2.5 px-2 text-center">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {loading ? (
              <tr><td colSpan={7} className="py-8 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-sky-400" />Loading history...</td></tr>
            ) : sortedTxs.length === 0 ? (
              <tr><td colSpan={7} className="py-8 text-center text-slate-400">No transactions match current filters.</td></tr>
            ) : (
              sortedTxs.map((tx) => {
                const fromOk = isActionableChainAddress(tx.from, selectedChain), toOk = Boolean(tx.to && isActionableChainAddress(tx.to, selectedChain))
                return (
                  <tr key={tx.hash} className={`transition-colors ${selectedHashes.has(tx.hash) ? 'bg-sky-950/25 hover:bg-sky-950/40' : 'hover:bg-slate-900/60'}`}>
                    <td className="py-2 px-2.5 w-8">
                      <input type="checkbox" checked={selectedHashes.has(tx.hash)} onChange={() => setSelectedHashes((prev) => { const n = new Set(prev); if (n.has(tx.hash)) n.delete(tx.hash); else n.add(tx.hash); return n })} aria-label={`Select transaction ${tx.hash}`} className="rounded border-slate-700 bg-slate-950 text-sky-500 cursor-pointer" />
                    </td>
                    <td className="py-2 px-2 text-xs font-mono text-slate-400">{tx.blockNumber}</td>
                    <td className="py-2 px-2 text-xs font-mono">
                      <a href={chainEntry.explorer.tx(tx.hash)} target="_blank" rel="noopener noreferrer" className="text-sky-400 hover:underline inline-flex items-center gap-1">
                        {tx.hash.slice(0, 8)}…{tx.hash.slice(-6)}<ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </td>
                    <td className={`py-2 px-2 text-xs font-mono ${selectedFromHashes.has(tx.hash) && fromOk ? 'bg-sky-500/10' : ''}`}>
                      {fromOk ? (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <input type="checkbox" aria-label={`Select From address ${tx.from}`} checked={selectedFromHashes.has(tx.hash)} onChange={() => setSelectedFromHashes((prev) => { const n = new Set(prev); if (n.has(tx.hash)) n.delete(tx.hash); else n.add(tx.hash); return n })} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer shrink-0" />
                          <span className="text-slate-300"><Eip8117Address address={tx.from} short /></span>
                          <ActivityTypeBadge chain={selectedChain} address={tx.from} compact />
                          <LookalikeBadge address={tx.from} />
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5" title="System block reward (no sender address)">
                          <input type="checkbox" disabled aria-label="Coinbase block reward (not selectable)" checked={false} className="rounded border-slate-800 bg-slate-950 opacity-35 cursor-not-allowed shrink-0" />
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono bg-amber-500/10 text-amber-300/90 border border-amber-500/25">{tx.from || 'Coinbase'}</span>
                        </div>
                      )}
                    </td>
                    <td className={`py-2 px-2 text-xs font-mono ${selectedToHashes.has(tx.hash) && toOk ? 'bg-emerald-500/10' : ''}`}>
                      {tx.to && toOk ? (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <input type="checkbox" aria-label={`Select To address ${tx.to}`} checked={selectedToHashes.has(tx.hash)} onChange={() => setSelectedToHashes((prev) => { const n = new Set(prev); if (n.has(tx.hash)) n.delete(tx.hash); else n.add(tx.hash); return n })} className="rounded border-slate-700 bg-slate-950 text-emerald-400 cursor-pointer shrink-0" />
                          <span className="text-slate-300"><Eip8117Address address={tx.to} short /></span>
                          <ActivityTypeBadge chain={selectedChain} address={tx.to} compact />
                          <LookalikeBadge address={tx.to} />
                        </div>
                      ) : <span className="text-violet-300">Contract Creation</span>}
                    </td>
                    <td className="py-2 px-2 text-xs font-mono text-right text-emerald-300 font-semibold">{tx.formattedValue}</td>
                    <td className="py-2 px-2 text-center">
                      <button type="button" onClick={() => setExplainTarget({ type: 'tx', title: `Transaction ${tx.hash.slice(0, 8)}…`, payload: { hash: tx.hash, from: tx.from, to: tx.to, valueFormatted: tx.formattedValue, methodName: tx.methodName } })} title="Explain transaction with AI" className="p-1.5 rounded bg-slate-800 text-slate-300 hover:text-cyan-300 cursor-pointer">
                        <Bot className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      <AiExplainModal target={explainTarget} onClose={() => setExplainTarget(null)} />
    </div>
  )
}
