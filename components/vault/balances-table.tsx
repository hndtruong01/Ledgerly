// components/vault/balances-table.tsx — Multi-chain native + ERC-20 balances with chain filter and per-row error resilience
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertCircle, RefreshCw } from 'lucide-react'
import {
  fetchErc20Balance,
  fetchNativeBalance,
  getAllChains,
  resolveChainConfig,
} from '@/lib/rpc'
import {
  selectCustomChains,
  selectRpcUrls,
  selectTokens,
  selectTrackedAddresses,
  selectWallets,
  useWalletStore,
} from '@/store/wallets'
import type {
  AddressChainBalanceRow,
  ChainConfig,
  ChainRpcMap,
  Erc20TokenConfig,
  TokenBalanceEntry,
  TrackedAddress,
  Wallet,
} from '@/types/wallet'

interface TargetEntry {
  rowKey: string
  targetId: string
  label: string
  address: string
  chain: string
}

export const BalancesTable = (): React.ReactElement => {
  const wallets: Wallet[] = useWalletStore(selectWallets)
  const trackedAddresses: TrackedAddress[] = useWalletStore(
    selectTrackedAddresses
  )
  const customChains: ChainConfig[] = useWalletStore(selectCustomChains)
  const tokens: Erc20TokenConfig[] = useWalletStore(selectTokens)
  const rpcUrls: ChainRpcMap = useWalletStore(selectRpcUrls)

  const [selectedChain, setSelectedChain] = useState<string>('all')
  const [rowsState, setRowsState] = useState<
    Record<string, AddressChainBalanceRow>
  >({})
  const [isRefreshingAll, setIsRefreshingAll] = useState<boolean>(false)

  const allChains: ChainConfig[] = getAllChains(customChains)

  const targets: TargetEntry[] = useMemo(() => {
    const combined: TargetEntry[] = []
    const seen = new Set<string>()

    for (const w of wallets) {
      const key = `${w.chain}:${w.address.toLowerCase()}`
      if (!seen.has(key)) {
        seen.add(key)
        combined.push({
          rowKey: key,
          targetId: w.id,
          label: w.label,
          address: w.address,
          chain: w.chain,
        })
      }
    }
    for (const t of trackedAddresses) {
      const key = `${t.chain}:${t.address.toLowerCase()}`
      if (!seen.has(key)) {
        seen.add(key)
        combined.push({
          rowKey: key,
          targetId: t.id,
          label: t.label,
          address: t.address,
          chain: t.chain,
        })
      }
    }

    if (selectedChain === 'all') {
      return combined
    }
    return combined.filter((item) => item.chain === selectedChain)
  }, [wallets, trackedAddresses, selectedChain])

  const refreshRow = useCallback(
    async (target: TargetEntry): Promise<void> => {
      const chainMeta: ChainConfig = resolveChainConfig(
        target.chain,
        customChains
      )
      const rpcUrl: string = rpcUrls[target.chain] ?? chainMeta.defaultRpcUrl
      const chainTokens: Erc20TokenConfig[] = tokens.filter(
        (tok) => tok.chain === target.chain
      )

      setRowsState((prev) => ({
        ...prev,
        [target.rowKey]: {
          rowKey: target.rowKey,
          targetId: target.targetId,
          label: target.label,
          address: target.address,
          chain: target.chain,
          nativeSymbol: chainMeta.symbol,
          nativeFormatted: prev[target.rowKey]?.nativeFormatted ?? null,
          tokenBalances: prev[target.rowKey]?.tokenBalances ?? [],
          status: 'loading',
          error: null,
          updatedAt: prev[target.rowKey]?.updatedAt ?? null,
        },
      }))

      try {
        const [nativeResult, tokenResults] = await Promise.all([
          fetchNativeBalance({
            address: target.address,
            chain: target.chain,
            rpcUrl,
            symbol: chainMeta.symbol,
          }),
          Promise.all(
            chainTokens.map(async (tok): Promise<TokenBalanceEntry> => {
              try {
                const formatted = await fetchErc20Balance({
                  walletAddress: target.address,
                  token: tok,
                  rpcUrl,
                })
                return {
                  tokenId: tok.id,
                  symbol: tok.symbol,
                  contractAddress: tok.contractAddress,
                  formatted,
                  error: null,
                }
              } catch (tokErr: unknown) {
                return {
                  tokenId: tok.id,
                  symbol: tok.symbol,
                  contractAddress: tok.contractAddress,
                  formatted: null,
                  error:
                    tokErr instanceof Error ? tokErr.message : 'Token RPC error',
                }
              }
            })
          ),
        ])

        setRowsState((prev) => ({
          ...prev,
          [target.rowKey]: {
            rowKey: target.rowKey,
            targetId: target.targetId,
            label: target.label,
            address: target.address,
            chain: target.chain,
            nativeSymbol: nativeResult.symbol,
            nativeFormatted: nativeResult.formatted,
            tokenBalances: tokenResults,
            status: 'success',
            error: null,
            updatedAt: nativeResult.fetchedAt,
          },
        }))
      } catch (err: unknown) {
        setRowsState((prev) => ({
          ...prev,
          [target.rowKey]: {
            rowKey: target.rowKey,
            targetId: target.targetId,
            label: target.label,
            address: target.address,
            chain: target.chain,
            nativeSymbol: chainMeta.symbol,
            nativeFormatted: null,
            tokenBalances: [],
            status: 'error',
            error: err instanceof Error ? err.message : 'RPC failure',
            updatedAt: new Date().toISOString(),
          },
        }))
      }
    },
    [customChains, rpcUrls, tokens]
  )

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
    if (targets.length > 0) {
      void refreshAll()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targets.length, selectedChain])

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 p-6 border-b border-slate-800">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-slate-100">
            Native & ERC-20 Balances
          </h2>
          <p className="text-xs text-slate-400">
            Total tracked rows:{' '}
            <span className="font-mono tabular-nums text-sky-400">
              {targets.length}
            </span>{' '}
            · Public addresses only · Per-row RPC fault isolation
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedChain}
            onChange={(e) => setSelectedChain(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200"
          >
            <option value="all">All Chains ({allChains.length})</option>
            {allChains.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.symbol})
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={targets.length === 0 || isRefreshingAll}
            onClick={() => void refreshAll()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isRefreshingAll ? 'animate-spin' : ''}`}
            />
            <span>{isRefreshingAll ? 'Refreshing...' : 'Refresh All'}</span>
          </button>
        </div>
      </div>

      {targets.length === 0 ? (
        <div className="p-10 text-center space-y-3">
          <p className="text-sm text-slate-300 font-medium">
            No wallets or tracked addresses for this chain filter
          </p>
          <div className="flex justify-center gap-3">
            <Link
              href="/wallets"
              className="px-4 py-2 text-xs font-medium text-slate-950 bg-sky-400 rounded-md"
            >
              Add Wallet
            </Link>
            <Link
              href="/derive"
              className="px-4 py-2 text-xs font-medium text-slate-200 bg-slate-800 rounded-md"
            >
              Derive & Track Addresses
            </Link>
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
                <th className="py-3 px-4 text-right">Native Balance</th>
                <th className="py-3 px-4">ERC-20 Token Balances</th>
                <th className="py-3 px-4">RPC Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-sm">
              {targets.map((target) => {
                const row = rowsState[target.rowKey]
                const chainMeta = resolveChainConfig(target.chain, customChains)
                const isLoading = row?.status === 'loading'

                return (
                  <tr
                    key={target.rowKey}
                    className="hover:bg-slate-900/80 transition-colors"
                  >
                    <td className="py-3.5 px-4 font-medium text-slate-100 whitespace-nowrap">
                      {target.label}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-300 whitespace-nowrap">
                      {chainMeta.name}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-sky-400 tabular-nums">
                      {target.address}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-sm tabular-nums whitespace-nowrap">
                      {isLoading ? (
                        <span className="text-slate-500">Loading...</span>
                      ) : row?.status === 'success' && row.nativeFormatted ? (
                        <span className="text-slate-100 font-semibold">
                          {row.nativeFormatted} {row.nativeSymbol}
                        </span>
                      ) : (
                        <span className="text-slate-500">
                          — {chainMeta.symbol}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono tabular-nums">
                      {!row || row.tokenBalances.length === 0 ? (
                        <span className="text-slate-500">None configured</span>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {row.tokenBalances.map((tb) => (
                            <span
                              key={tb.tokenId}
                              className={
                                tb.error ? 'text-rose-400' : 'text-slate-200'
                              }
                            >
                              {tb.formatted ?? 'ERR'} {tb.symbol}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      {isLoading ? (
                        <span className="text-sky-400">Querying RPC...</span>
                      ) : row?.status === 'error' ? (
                        <span className="inline-flex items-center gap-1 text-rose-400">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{row.error}</span>
                        </span>
                      ) : row?.status === 'success' ? (
                        <span className="text-emerald-400 font-mono tabular-nums">
                          Synced
                        </span>
                      ) : (
                        <span className="text-slate-500">Idle</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={isLoading}
                        onClick={() => void refreshRow(target)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`}
                        />
                        <span>Refresh</span>
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
