// components/vault/balances-table.tsx — Multi-chain table with Include tokens toggle, Multicall3 aggregate3, zero-balance filter, and CSV export
'use client'

import { useCallback, useMemo, useState } from 'react'
import Link from 'next/link'
import { Download, Filter, RefreshCw } from 'lucide-react'
import { SortableColumnHeader, useSortableTable } from '@/components/ui/sortable-table'
import { BalanceRow, type TargetEntry } from '@/components/vault/balance-row'
import { buildBalanceCsvItemsFromRows, exportBalancesToCsv } from '@/lib/csv-export'
import {
  consumeAddressCheckQuota, dedupeAddressCheck, enqueueBalanceRequest,
  fetchMulticall3TokenBalances, fetchNativeBalance, getAllChains, getEffectiveChainTokens, resolveChainConfig,
} from '@/lib/rpc'
import { compareAddressesHex, compareNumbers, compareStrings, type SortColumnComparatorMap } from '@/lib/sortable-table'
import {
  selectCustomChains, selectRpcUrls, selectTokens, selectTrackedAddresses, selectWallets, useWalletStore,
} from '@/store/wallets'
import type { AddressChainBalanceRow, ChainConfig, TokenBalanceEntry, TrackedAddress, Wallet } from '@/types/wallet'

type BalancesSortColumn = 'label' | 'chain' | 'address' | 'balance' | 'block' | 'status'

const collectTargets = (wallets: Wallet[], tracked: TrackedAddress[], chain: string): TargetEntry[] => {
  const list: TargetEntry[] = []
  const seen = new Set<string>()
  for (const item of [...wallets, ...tracked]) {
    const key = `${item.chain}:${item.address.toLowerCase()}`
    if (!seen.has(key) && (chain === 'all' || item.chain === chain)) {
      seen.add(key)
      list.push({ rowKey: key, targetId: item.id, label: item.label, address: item.address, chain: item.chain })
    }
  }
  return list
}

export const BalancesTable = (): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const customChains = useWalletStore(selectCustomChains)
  const tokens = useWalletStore(selectTokens)
  const rpcUrls = useWalletStore(selectRpcUrls)

  const [selectedChain, setSelectedChain] = useState<string>('all')
  const [hideZero, setHideZero] = useState<boolean>(false)
  const [includeTokens, setIncludeTokens] = useState<boolean>(false)
  const [rowsState, setRowsState] = useState<Record<string, AddressChainBalanceRow>>({})
  const [isRefreshingAll, setIsRefreshingAll] = useState<boolean>(false)

  const allChains: ChainConfig[] = getAllChains(customChains)
  const relevantTokens = useMemo(
    () => (includeTokens ? tokens.filter((t) => selectedChain === 'all' || t.chain === selectedChain) : []),
    [tokens, selectedChain, includeTokens]
  )
  const targets = useMemo(() => collectTargets(wallets, trackedAddresses, selectedChain), [wallets, trackedAddresses, selectedChain])

  const visibleTargets = useMemo(() => {
    if (!hideZero) return targets
    return targets.filter((target) => {
      const row = rowsState[target.rowKey]
      if (!row || row.status !== 'success') return true
      const nativeZero = !row.nativeFormatted || parseFloat(row.nativeFormatted) === 0
      const tokensZero = row.tokenBalances.every((b) => !b.formatted || parseFloat(b.formatted) === 0)
      return !(nativeZero && tokensZero)
    })
  }, [targets, hideZero, rowsState])

  const comparators = useMemo<SortColumnComparatorMap<TargetEntry, BalancesSortColumn>>(
    () => ({
      label: (a, b) => compareStrings(a.label, b.label),
      chain: (a, b) => compareStrings(a.chain, b.chain),
      address: (a, b) => compareAddressesHex(a.address, b.address),
      balance: (a, b) =>
        compareNumbers(rowsState[a.rowKey]?.nativeFormatted ?? 0, rowsState[b.rowKey]?.nativeFormatted ?? 0),
      block: (a, b) =>
        compareNumbers(rowsState[a.rowKey]?.blockNumber ?? 0, rowsState[b.rowKey]?.blockNumber ?? 0),
      status: (a, b) =>
        compareStrings(rowsState[a.rowKey]?.status ?? 'idle', rowsState[b.rowKey]?.status ?? 'idle'),
    }),
    [rowsState]
  )

  const { sortedRows, sortState, toggleSort } = useSortableTable<TargetEntry, BalancesSortColumn>({
    rows: visibleTargets,
    comparators,
    defaultSort: { column: 'balance', direction: 'desc' },
  })

  const refreshRow = useCallback(async (target: TargetEntry): Promise<void> => {
    const chainMeta = resolveChainConfig(target.chain, customChains)
    const chainTokens = getEffectiveChainTokens(target.chain, tokens)
    setRowsState((prev) => ({
      ...prev,
      [target.rowKey]: {
        ...prev[target.rowKey],
        rowKey: target.rowKey, targetId: target.targetId, label: target.label, address: target.address, chain: target.chain,
        nativeSymbol: chainMeta.symbol, nativeFormatted: prev[target.rowKey]?.nativeFormatted ?? null, tokenBalances: prev[target.rowKey]?.tokenBalances ?? [],
        status: 'loading', error: null, updatedAt: prev[target.rowKey]?.updatedAt ?? null,
      },
    }))

    try {
      const rowResult = await dedupeAddressCheck(target.chain, target.address, includeTokens, async () => {
        if (!consumeAddressCheckQuota(target.chain, target.address)) throw new Error('Hourly limit of 60 address checks reached')
        return enqueueBalanceRequest(async () => {
          const nativeResult = await fetchNativeBalance({ address: target.address, chain: target.chain, userRpcMap: rpcUrls, symbol: chainMeta.symbol })
          let tokenResults: TokenBalanceEntry[] = []
          if (includeTokens && chainTokens.length > 0) {
            const tokenMap = await fetchMulticall3TokenBalances({ walletAddress: target.address, chain: target.chain, tokens: chainTokens, userRpcMap: rpcUrls })
            tokenResults = chainTokens.map((tok): TokenBalanceEntry => {
              const hit = tokenMap[tok.contractAddress.toLowerCase()] ?? tokenMap[tok.symbol.toUpperCase()]
              return { tokenId: tok.id, symbol: tok.symbol, contractAddress: tok.contractAddress, formatted: hit ? hit.formatted : '0.0000', error: null }
            })
          }
          return { nativeResult, tokenResults }
        })
      })

      setRowsState((prev) => ({
        ...prev,
        [target.rowKey]: {
          rowKey: target.rowKey, targetId: target.targetId, label: target.label, address: target.address, chain: target.chain,
          nativeSymbol: rowResult.nativeResult.symbol, nativeFormatted: rowResult.nativeResult.formatted, tokenBalances: rowResult.tokenResults, status: 'success', error: null,
          updatedAt: rowResult.nativeResult.fetchedAt, endpointUsed: rowResult.nativeResult.endpointUsed ?? rowResult.nativeResult.rpcUrl,
          blockNumber: rowResult.nativeResult.blockNumber ?? null, latencyMs: rowResult.nativeResult.latencyMs ?? null,
        },
      }))
    } catch (err: unknown) {
      setRowsState((prev) => ({
        ...prev,
        [target.rowKey]: {
          rowKey: target.rowKey, targetId: target.targetId, label: target.label, address: target.address, chain: target.chain,
          nativeSymbol: chainMeta.symbol, nativeFormatted: null, tokenBalances: [], status: 'error',
          error: err instanceof Error ? err.message : 'RPC failure', updatedAt: new Date().toISOString(), endpointUsed: null, blockNumber: null, latencyMs: null,
        },
      }))
    }
  }, [customChains, tokens, rpcUrls, includeTokens])

  const refreshAll = useCallback(async (): Promise<void> => {
    if (targets.length === 0 || isRefreshingAll) return
    setIsRefreshingAll(true)
    try { await Promise.all(targets.map((t) => refreshRow(t))) }
    finally { setIsRefreshingAll(false) }
  }, [targets, isRefreshingAll, refreshRow])

  const handleExportCsv = (): void => {
    exportBalancesToCsv(buildBalanceCsvItemsFromRows(sortedRows, rowsState))
  }

  const totalNative = useMemo(() => sortedRows.reduce((acc, t) => acc + (parseFloat(rowsState[t.rowKey]?.nativeFormatted || '0') || 0), 0), [sortedRows, rowsState])

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 border-b border-slate-800">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Ethereum &amp; Multi-Chain Balances</h2>
          <p className="text-xs text-slate-400">Total addresses: <span className="font-mono text-sky-400">{targets.length}</span> · Native check = 1 JSON-RPC batch POST; Include tokens = 1 Multicall3 aggregate3 eth_call</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
            <input type="checkbox" checked={includeTokens} onChange={(e) => setIncludeTokens(e.target.checked)} className="rounded border-slate-700 bg-slate-900 text-sky-500 focus:ring-0" />
            <span>Include tokens</span>
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
            <input type="checkbox" checked={hideZero} onChange={(e) => setHideZero(e.target.checked)} className="rounded border-slate-700 bg-slate-900 text-sky-500 focus:ring-0" />
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <span>Hide zero balances</span>
          </label>
          <select value={selectedChain} onChange={(e) => setSelectedChain(e.target.value)} className="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
            <option value="all">All Chains ({allChains.length})</option>
            {allChains.map((c) => (<option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>))}
          </select>
          <button type="button" disabled={sortedRows.length === 0} onClick={handleExportCsv} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-200 bg-emerald-950/70 hover:bg-emerald-900 border border-emerald-500/40 disabled:opacity-40 rounded-md cursor-pointer">
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            <span>Export CSV</span>
          </button>
          <button type="button" disabled={targets.length === 0 || isRefreshingAll} onClick={() => void refreshAll()} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md cursor-pointer">
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingAll ? 'animate-spin' : ''}`} />
            <span>{isRefreshingAll ? 'Refreshing...' : 'Refresh All'}</span>
          </button>
        </div>
      </div>
      {sortedRows.length === 0 ? (
        <div className="p-10 text-center space-y-3">
          <p className="text-sm text-slate-300 font-medium">No wallets match the current filter</p>
          <div className="flex justify-center gap-3"><Link href="/wallets" className="px-4 py-2 text-xs font-medium text-slate-950 bg-sky-400 rounded-md">Add Wallet</Link></div>
        </div>
      ) : (
        <div className="w-full max-w-full overflow-x-auto">
          <table className="w-full min-w-[580px] md:min-w-0 table-auto text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-medium text-slate-400 bg-slate-950/60">
                <SortableColumnHeader column="label" label="Label" sortState={sortState} onToggle={toggleSort} className="py-3 px-3 sm:px-4" />
                <SortableColumnHeader column="chain" label="Chain" sortState={sortState} onToggle={toggleSort} className="py-3 px-2.5 sm:px-3" />
                <SortableColumnHeader column="address" label="Public Address" sortState={sortState} onToggle={toggleSort} className="py-3 px-3 sm:px-4" />
                <SortableColumnHeader column="balance" label={`Native ${selectedChain !== 'all' ? `(${resolveChainConfig(selectedChain).symbol})` : 'Balance'}`} align="right" defaultDirection="desc" sortState={sortState} onToggle={toggleSort} className="py-3 px-3 sm:px-4" />
                {relevantTokens.map((tok) => (<th key={tok.id} className="py-3 px-3 text-right">{tok.symbol}</th>))}
                <th className="hidden lg:table-cell py-3 px-3">Endpoint Used</th>
                <SortableColumnHeader column="block" label="Block #" defaultDirection="desc" sortState={sortState} onToggle={toggleSort} className="hidden lg:table-cell py-3 px-3" />
                <SortableColumnHeader column="status" label="Status" sortState={sortState} onToggle={toggleSort} className="py-3 px-2.5 sm:px-3" />
                <th className="py-3 px-3 sm:px-4 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-sm">
              {sortedRows.map((target) => (
                <BalanceRow key={target.rowKey} target={target} chainMeta={resolveChainConfig(target.chain, customChains)} tokens={relevantTokens} row={rowsState[target.rowKey]} onRefresh={(t) => void refreshRow(t)} />
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-700 bg-slate-950/90 text-xs font-semibold text-slate-200">
              <tr>
                <td className="py-3 px-4 text-sky-400">Total ({sortedRows.length})</td>
                <td className="py-3 px-3"></td>
                <td className="py-3 px-4"></td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-100">{totalNative.toFixed(4)}</td>
                {relevantTokens.map((tok) => {
                  const sum = sortedRows.reduce((acc, t) => {
                    const tb = rowsState[t.rowKey]?.tokenBalances?.find((b) => b.tokenId === tok.id || b.contractAddress.toLowerCase() === tok.contractAddress.toLowerCase())
                    return acc + (parseFloat(tb?.formatted || '0') || 0)
                  }, 0)
                  return (<td key={tok.id} className="py-3 px-3 text-right font-mono tabular-nums text-slate-100">{sum.toFixed(4)}</td>)
                })}
                <td className="py-3 px-3" colSpan={4}></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  )
}
