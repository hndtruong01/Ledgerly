// components/vault/balances-table.tsx — On-chain native balance table with per-wallet and parallel refresh
'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertCircle, RefreshCw } from 'lucide-react'
import { CHAIN_REGISTRY, fetchNativeBalance } from '@/lib/rpc'
import { selectRpcUrls, selectWallets, useWalletStore } from '@/store/wallets'
import type {
  ChainRpcMap,
  FetchBalanceResult,
  Wallet,
  WalletBalanceEntry,
} from '@/types/wallet'

export const BalancesTable = (): React.ReactElement => {
  const wallets: Wallet[] = useWalletStore(selectWallets)
  const rpcUrls: ChainRpcMap = useWalletStore(selectRpcUrls)

  const [balances, setBalances] = useState<Record<string, WalletBalanceEntry>>(
    {}
  )
  const [isRefreshingAll, setIsRefreshingAll] = useState<boolean>(false)

  const refreshSingleWallet = useCallback(
    async (wallet: Wallet): Promise<void> => {
      const chainMeta =
        CHAIN_REGISTRY[wallet.chain] ?? CHAIN_REGISTRY.ethereum
      const rpcUrl: string =
        rpcUrls[wallet.chain] ?? chainMeta.defaultRpcUrl

      setBalances((prev) => ({
        ...prev,
        [wallet.id]: {
          walletId: wallet.id,
          address: wallet.address,
          chain: wallet.chain,
          symbol: chainMeta.symbol,
          rawWei: prev[wallet.id]?.rawWei ?? null,
          formatted: prev[wallet.id]?.formatted ?? null,
          status: 'loading',
          error: null,
          updatedAt: prev[wallet.id]?.updatedAt ?? null,
        },
      }))

      try {
        // Strictly pass public wallet.address only — never mnemonics or private keys
        const result: FetchBalanceResult = await fetchNativeBalance({
          address: wallet.address,
          chain: wallet.chain,
          rpcUrl,
        })

        setBalances((prev) => ({
          ...prev,
          [wallet.id]: {
            walletId: wallet.id,
            address: wallet.address,
            chain: wallet.chain,
            symbol: result.symbol,
            rawWei: result.rawWei,
            formatted: result.formatted,
            status: 'success',
            error: null,
            updatedAt: result.fetchedAt,
          },
        }))
      } catch (err: unknown) {
        const errorMessage: string =
          err instanceof Error ? err.message : 'RPC balance query failed'
        setBalances((prev) => ({
          ...prev,
          [wallet.id]: {
            walletId: wallet.id,
            address: wallet.address,
            chain: wallet.chain,
            symbol: chainMeta.symbol,
            rawWei: null,
            formatted: null,
            status: 'error',
            error: errorMessage,
            updatedAt: new Date().toISOString(),
          },
        }))
      }
    },
    [rpcUrls]
  )

  const refreshAllWallets = useCallback(async (): Promise<void> => {
    if (wallets.length === 0) {
      return
    }
    setIsRefreshingAll(true)
    try {
      await Promise.all(wallets.map((wallet) => refreshSingleWallet(wallet)))
    } finally {
      setIsRefreshingAll(false)
    }
  }, [wallets, refreshSingleWallet])

  useEffect(() => {
    if (wallets.length > 0) {
      void refreshAllWallets()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallets.length])

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 p-6 border-b border-slate-800">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            On-Chain Native Balances
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Queries eth_getBalance using public 0x addresses only · 8,000ms
            timeout per request
          </p>
        </div>

        <button
          type="button"
          disabled={wallets.length === 0 || isRefreshingAll}
          onClick={() => {
            void refreshAllWallets()
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${isRefreshingAll ? 'animate-spin' : ''}`}
          />
          <span>{isRefreshingAll ? 'Refreshing All...' : 'Refresh All'}</span>
        </button>
      </div>

      {wallets.length === 0 ? (
        <div className="p-10 text-center space-y-3">
          <p className="text-sm text-slate-300 font-medium">
            No saved wallets available to query
          </p>
          <p className="text-xs text-slate-500">
            Add or generate a wallet first to inspect its native balance across
            your configured RPC endpoints.
          </p>
          <div>
            <Link
              href="/wallets"
              className="inline-flex items-center px-4 py-2 text-xs font-medium text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Go to Wallets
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
                <th className="py-3 px-4">Status / RPC Response</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-sm">
              {wallets.map((wallet) => {
                const entry: WalletBalanceEntry | undefined =
                  balances[wallet.id]
                const chainMeta =
                  CHAIN_REGISTRY[wallet.chain] ?? CHAIN_REGISTRY.ethereum
                const isLoading: boolean = entry?.status === 'loading'

                return (
                  <tr
                    key={wallet.id}
                    className="hover:bg-slate-900/80 transition-colors"
                  >
                    <td className="py-3.5 px-4 font-medium text-slate-100 whitespace-nowrap">
                      {wallet.label}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-300 whitespace-nowrap">
                      {chainMeta.name}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-sky-400 tabular-nums">
                      {wallet.address}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-sm tabular-nums whitespace-nowrap">
                      {isLoading ? (
                        <span className="text-slate-500">Loading...</span>
                      ) : entry?.status === 'success' && entry.formatted ? (
                        <span className="text-slate-100 font-semibold">
                          {entry.formatted} {entry.symbol}
                        </span>
                      ) : (
                        <span className="text-slate-500">
                          — {chainMeta.symbol}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      {isLoading ? (
                        <span className="text-sky-400">
                          Querying RPC endpoint...
                        </span>
                      ) : entry?.status === 'error' ? (
                        <span className="inline-flex items-center gap-1.5 text-rose-400">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{entry.error}</span>
                        </span>
                      ) : entry?.status === 'success' ? (
                        <span className="text-emerald-400 font-mono tabular-nums">
                          Synced{' '}
                          {entry.updatedAt
                            ? new Date(entry.updatedAt).toLocaleTimeString()
                            : ''}
                        </span>
                      ) : (
                        <span className="text-slate-500">Idle</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={isLoading}
                        onClick={() => {
                          void refreshSingleWallet(wallet)
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
