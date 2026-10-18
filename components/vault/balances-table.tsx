// components/vault/balances-table.tsx — Multi-chain native balances with chainId validation, endpoint info, and latency
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { RefreshCw } from 'lucide-react'
import { BalanceRow, type TargetEntry } from '@/components/vault/balance-row'
import { fetchNativeBalance, getAllChains, resolveChainConfig } from '@/lib/rpc'
import {
  selectCustomChains,
  selectRpcUrls,
  selectTrackedAddresses,
  selectWallets,
  useWalletStore,
} from '@/store/wallets'
import type { AddressChainBalanceRow, ChainConfig, ChainRpcMap, TrackedAddress, Wallet } from '@/types/wallet'

const collectTargets = (wallets: Wallet[], tracked: TrackedAddress[], chain: string): TargetEntry[] => {
  const combined: TargetEntry[] = []
  const seen = new Set<string>()
  for (const item of [...wallets, ...tracked]) {
    const key = `${item.chain}:${item.address.toLowerCase()}`
    if (!seen.has(key) && (chain === 'all' || item.chain === chain)) {
      seen.add(key)
      combined.push({ rowKey: key, targetId: item.id, label: item.label, address: item.address, chain: item.chain })
    }
  }
  return combined
}

export const BalancesTable = (): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const trackedAddresses = useWalletStore(selectTrackedAddresses)
  const customChains = useWalletStore(selectCustomChains)
  const rpcUrls: ChainRpcMap = useWalletStore(selectRpcUrls)

  const [selectedChain, setSelectedChain] = useState<string>('all')
  const [rowsState, setRowsState] = useState<Record<string, AddressChainBalanceRow>>({})
  const [isRefreshingAll, setIsRefreshingAll] = useState<boolean>(false)

  const allChains: ChainConfig[] = getAllChains(customChains)
  const targets = useMemo(() => collectTargets(wallets, trackedAddresses, selectedChain), [wallets, trackedAddresses, selectedChain])

  const refreshRow = useCallback(async (target: TargetEntry): Promise<void> => {
    const chainMeta = resolveChainConfig(target.chain, customChains)
    setRowsState((prev) => ({
      ...prev,
      [target.rowKey]: {
        ...prev[target.rowKey],
        rowKey: target.rowKey, targetId: target.targetId, label: target.label, address: target.address, chain: target.chain,
        nativeSymbol: chainMeta.symbol, nativeFormatted: prev[target.rowKey]?.nativeFormatted ?? null, tokenBalances: [],
        status: 'loading', error: null, updatedAt: prev[target.rowKey]?.updatedAt ?? null,
      },
    }))
    try {
      const res = await fetchNativeBalance({ address: target.address, chain: target.chain, userRpcMap: rpcUrls, symbol: chainMeta.symbol })
      setRowsState((prev) => ({
        ...prev,
        [target.rowKey]: {
          rowKey: target.rowKey, targetId: target.targetId, label: target.label, address: target.address, chain: target.chain,
          nativeSymbol: res.symbol, nativeFormatted: res.formatted, tokenBalances: [], status: 'success', error: null,
          updatedAt: res.fetchedAt, endpointUsed: res.endpointUsed ?? res.rpcUrl, blockNumber: res.blockNumber ?? null, latencyMs: res.latencyMs ?? null,
        },
      }))
    } catch (err: unknown) {
      setRowsState((prev) => ({
        ...prev,
        [target.rowKey]: {
          rowKey: target.rowKey, targetId: target.targetId, label: target.label, address: target.address, chain: target.chain,
          nativeSymbol: chainMeta.symbol, nativeFormatted: null, tokenBalances: [], status: 'error',
          error: err instanceof Error ? err.message : 'RPC failure', updatedAt: new Date().toISOString(),
          endpointUsed: null, blockNumber: null, latencyMs: null,
        },
      }))
    }
  }, [customChains, rpcUrls])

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

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 p-6 border-b border-slate-800">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Ethereum & Multi-Chain Balances</h2>
          <p className="text-xs text-slate-400">Total addresses: <span className="font-mono text-sky-400">{targets.length}</span> · Hardened chainId 0x1 check & failover</p>
        </div>
        <div className="flex items-center gap-3">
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
      {targets.length === 0 ? (
        <div className="p-10 text-center space-y-3">
          <p className="text-sm text-slate-300 font-medium">No wallets or tracked addresses found</p>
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
                <th className="py-3 px-4">Chain</th>
                <th className="py-3 px-4">Public Address</th>
                <th className="py-3 px-4 text-right">Balance</th>
                <th className="py-3 px-4">Endpoint Used</th>
                <th className="py-3 px-4">Block #</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-sm">
              {targets.map((target) => (
                <BalanceRow key={target.rowKey} target={target} chainMeta={resolveChainConfig(target.chain, customChains)} row={rowsState[target.rowKey]} onRefresh={(t) => void refreshRow(t)} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
