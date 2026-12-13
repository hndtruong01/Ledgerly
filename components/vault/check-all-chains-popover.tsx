// components/vault/check-all-chains-popover.tsx — Popover table (chain, balance, status, time) for single-address "Check all chains" across all enabled EVM chains
'use client'

import { useEffect, useState } from 'react'
import { Layers, Loader2, RefreshCw, X } from 'lucide-react'
import { type AllChainsCheckRow, checkAllEvmChainsForAddress } from '@/lib/rpc'
import { selectCustomChains, selectRpcUrls, useWalletStore } from '@/store/wallets'
import type { PersistedBalanceSnapshot, WalletStorageOrigin } from '@/types/wallet'

export interface CheckAllChainsPopoverProps {
  address: string
  walletId?: string | null
  label?: string
  storageOrigin?: WalletStorageOrigin
  onClose: () => void
  onCompleted?: (rows: AllChainsCheckRow[]) => void
}

export const CheckAllChainsPopover = ({
  address,
  walletId,
  label,
  storageOrigin,
  onClose,
  onCompleted,
}: CheckAllChainsPopoverProps): React.ReactElement => {
  const rpcUrls = useWalletStore(selectRpcUrls)
  const customChains = useWalletStore(selectCustomChains)
  const updateAddressBalance = useWalletStore((s) => s.updateAddressBalance)

  const [loading, setLoading] = useState<boolean>(true)
  const [rows, setRows] = useState<AllChainsCheckRow[]>([])
  const [unsyncedChains, setUnsyncedChains] = useState<ReadonlySet<string>>(() => new Set())

  const runAllChainsCheck = async (): Promise<void> => {
    setLoading(true)
    try {
      const results = await checkAllEvmChainsForAddress({
        address,
        rpcMap: rpcUrls,
        customChains,
      })
      setRows(results)
      const failedSync = new Set<string>()

      await Promise.all(
        results.map(async (r) => {
          const isFailed = r.status === 'error' || r.status === 'rate_limited'
          const snap: PersistedBalanceSnapshot = {
            eth: { raw: isFailed ? '' : r.rawWei, formatted: isFailed ? '' : r.formatted },
            usdt: { raw: isFailed ? '' : '0', formatted: isFailed ? '' : '0.0000' },
            usdc: { raw: isFailed ? '' : '0', formatted: isFailed ? '' : '0.0000' },
            symbol: r.symbol,
            status: r.status,
            endpoint: r.endpointUsed,
            blockNumber: r.blockNumber,
            checkedAt: r.checkedAt,
            ...(r.error ? { lastErrorAt: r.checkedAt } : {}),
          }
          const synced = await updateAddressBalance({
            id: walletId ?? undefined,
            chain: r.chainId,
            address,
            label,
            storageOrigin,
            balance: snap,
          })
          if (!synced) failedSync.add(r.chainId)
        })
      )
      setUnsyncedChains(failedSync)
      onCompleted?.(results)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void runAllChainsCheck()
  }, [address])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-950 p-3.5 sm:p-4 shadow-2xl">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Layers className="h-4 w-4 text-sky-400 shrink-0" />
            <div className="min-w-0">
              <h4 className="text-xs font-semibold text-slate-100">Check All Enabled EVM Chains</h4>
              <p className="truncate font-mono text-[11px] text-sky-400" title={address}>{address}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" disabled={loading} onClick={() => void runAllChainsCheck()} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 sm:px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer">
              <RefreshCw className={`h-3 w-3 text-sky-400 ${loading ? 'animate-spin' : ''}`} />
              <span>Re-check</span>
            </button>
            <button type="button" onClick={onClose} aria-label="Close all-chains popover" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {loading && rows.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
            <span>Querying batched native balances across all enabled EVM chains…</span>
          </div>
        ) : (
          <div className="max-h-80 overflow-auto rounded-lg border border-slate-800">
            <table className="w-full min-w-[420px] sm:min-w-0 text-left text-xs">
              <thead className="bg-slate-900/90 text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-3 py-2">Chain</th>
                  <th className="px-3 py-2">Balance</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-mono">
                {rows.map((r) => {
                  const isPositive = r.status === 'ok'
                  const isErr = r.status === 'error' || r.status === 'rate_limited'
                  let timeShort = '—'
                  try {
                    timeShort = new Date(r.checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                  } catch {}
                  return (
                    <tr key={r.chainId} className={isPositive ? 'bg-emerald-950/25' : ''}>
                      <td className="px-3 py-2 font-sans">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: r.color }} />
                          <span className="font-medium text-slate-200">{r.chainName}</span>
                        </div>
                      </td>
                      <td className={`px-3 py-2 tabular-nums ${isPositive ? 'font-semibold text-emerald-300' : 'text-slate-200'}`}>
                        {isErr ? '—' : `${r.formatted} ${r.symbol}`}
                      </td>
                      <td className="px-3 py-2 font-sans">
                        <div className="inline-flex items-center gap-1 flex-wrap">
                          <span title={r.error ?? r.endpointUsed} className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${isPositive ? 'bg-emerald-500/20 text-emerald-300' : isErr ? 'bg-rose-500/20 text-rose-300' : 'bg-slate-800 text-slate-300'}`}>
                            {r.status === 'ok' ? 'Funded' : r.status === 'zero' ? 'Zero' : r.status === 'rate_limited' ? '429 Cooldown' : 'Error'}
                          </span>
                          {unsyncedChains.has(r.chainId) && (
                            <span className="px-1 py-0.5 text-[9px] font-mono font-semibold rounded bg-amber-950/80 text-amber-300 border border-amber-500/50" title="Owner store write failed">
                              Not synced
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right text-[11px] text-slate-400 tabular-nums">{timeShort}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
