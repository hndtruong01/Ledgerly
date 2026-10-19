// components/vault/balances-table.tsx — Multi-chain table with token columns, batch loading, zero-balance filter, and total row
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Filter, RefreshCw } from 'lucide-react'
import { BalanceRow, type TargetEntry } from '@/components/vault/balance-row'
import { fetchErc20Balance, fetchNativeBalance, getAllChains, resolveChainConfig } from '@/lib/rpc'
import {
  selectCustomChains,
  selectRpcUrls,
  selectTokens,
  selectTrackedAddresses,
  selectWallets,
  useWalletStore,
} from '@/store/wallets'
import type { AddressChainBalanceRow, ChainConfig, Erc20TokenConfig, TokenBalanceEntry, TrackedAddress, Wallet } from '@/types/wallet'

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
  const [rowsState, setRowsState] = useState<Record<string, AddressChainBalanceRow>>({})
  const [isRefreshingAll, setIsRefreshingAll] = useState<boolean>(false)

  const allChains: ChainConfig[] = getAllChains(customChains)
  const relevantTokens = useMemo(() => tokens.filter((t) => selectedChain === 'all' || t.chain === selectedChain), [tokens, selectedChain])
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

  const refreshRow = useCallback(async (target: TargetEntry): Promise<void> => {
    const chainMeta = resolveChainConfig(target.chain, customChains)
    const chainTokens = tokens.filter((t) => t.chain === target.chain)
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
      const [nativeResult, ...tokenResults] = await Promise.all([
        fetchNativeBalance({ address: target.address, chain: target.chain, userRpcMap: rpcUrls, symbol: chainMeta.symbol }),
        ...chainTokens.map(async (tok): Promise<TokenBalanceEntry> => {
          try {
            const formatted = await fetchErc20Balance({ walletAddress: target.address, token: tok, userRpcMap: rpcUrls })
            return { tokenId: tok.id, symbol: tok.symbol, contractAddress: tok.contractAddress, formatted, error: null }
          } catch (err: unknown) {
            return { tokenId: tok.id, symbol: tok.symbol, contractAddress: tok.contractAddress, formatted: null, error: err instanceof Error ? err.message : 'Error' }
          }
        }),
      ])
      setRowsState((prev) => ({
        ...prev,
        [target.rowKey]: {
          rowKey: target.rowKey, targetId: target.targetId, label: target.label, address: target.address, chain: target.chain,
          nativeSymbol: nativeResult.symbol, nativeFormatted: nativeResult.formatted, tokenBalances: tokenResults, status: 'success', error: null,
          updatedAt: nativeResult.fetchedAt, endpointUsed: nativeResult.endpointUsed ?? nativeResult.rpcUrl, blockNumber: nativeResult.blockNumber ?? null, latencyMs: nativeResult.latencyMs ?? null,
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
  }, [customChains, tokens, rpcUrls])

  const refreshAll = useCallback(async (): Promise<void> => {
    if (targets.length === 0) return
    setIsRefreshingAll(true)
    try {
      await Promise.all(targets.map((t) => refreshRow(t)))
    } finally {
      setIsRefreshingAll(false)
    }
  }, [targets, refreshRow])

  useEffect(() => {
    if (targets.length > 0) void refreshAll()
  }, [targets.length, selectedChain, refreshAll])

  const totalNative = useMemo(() => visibleTargets.reduce((acc, t) => acc + (parseFloat(rowsState[t.rowKey]?.nativeFormatted || '0') || 0), 0), [visibleTargets, rowsState])

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 border-b border-slate-800">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Ethereum & Multi-Chain Balances</h2>
          <p className="text-xs text-slate-400">Total addresses: <span className="font-mono text-sky-400">{targets.length}</span> · One-batch per-address query with ERC-20 columns</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
            <input type="checkbox" checked={hideZero} onChange={(e) => setHideZero(e.target.checked)} className="rounded border-slate-700 bg-slate-900 text-sky-500 focus:ring-0" />
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <span>Hide zero balances</span>
          </label>
          <select value={selectedChain} onChange={(e) => setSelectedChain(e.target.value)} className="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
            <option value="all">All Chains ({allChains.length})</option>
            {allChains.map((c) => (<option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>))}
          </select>
          <button type="button" disabled={targets.length === 0 || isRefreshingAll} onClick={() => void refreshAll()} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md cursor-pointer">
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingAll ? 'animate-spin' : ''}`} />
            <span>{isRefreshingAll ? 'Refreshing...' : 'Refresh All'}</span>
          </button>
        </div>
      </div>
      {visibleTargets.length === 0 ? (
        <div className="p-10 text-center space-y-3">
          <p className="text-sm text-slate-300 font-medium">No wallets match the current filter</p>
          <div className="flex justify-center gap-3">
            <Link href="/wallets" className="px-4 py-2 text-xs font-medium text-slate-950 bg-sky-400 rounded-md">Add Wallet</Link>
            <Link href="/derive" className="px-4 py-2 text-xs font-medium text-slate-200 bg-slate-800 rounded-md">Derive Addresses</Link>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-medium text-slate-400 bg-slate-950/60">
                <th className="py-3 px-4">Label</th>
                <th className="py-3 px-3">Chain</th>
                <th className="py-3 px-4">Public Address</th>
                <th className="py-3 px-4 text-right">Native {selectedChain !== 'all' ? `(${resolveChainConfig(selectedChain).symbol})` : 'Balance'}</th>
                {relevantTokens.map((tok) => (<th key={tok.id} className="py-3 px-3 text-right">{tok.symbol}</th>))}
                <th className="py-3 px-3">Endpoint Used</th>
                <th className="py-3 px-3">Block #</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-sm">
              {visibleTargets.map((target) => (
                <BalanceRow key={target.rowKey} target={target} chainMeta={resolveChainConfig(target.chain, customChains)} tokens={relevantTokens} row={rowsState[target.rowKey]} onRefresh={(t) => void refreshRow(t)} />
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-700 bg-slate-950/90 text-xs font-semibold text-slate-200">
              <tr>
                <td className="py-3 px-4 text-sky-400">Total ({visibleTargets.length})</td>
                <td className="py-3 px-3"></td>
                <td className="py-3 px-4"></td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-100">{totalNative.toFixed(4)}</td>
                {relevantTokens.map((tok) => {
                  const sum = visibleTargets.reduce((acc, t) => {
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
