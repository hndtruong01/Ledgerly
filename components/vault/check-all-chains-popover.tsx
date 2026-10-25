// components/vault/check-all-chains-popover.tsx — Popover table (chain, balance, status, time) for single-address "Check all chains" across all enabled EVM chains
'use client'

import { useEffect, useState } from 'react'
import { Layers, Loader2, RefreshCw, X } from 'lucide-react'
import { type AllChainsCheckRow, checkAllEvmChainsForAddress, getHourlyChecksRemaining } from '@/lib/rpc'
import { selectCustomChains, selectRpcUrls, useWalletStore } from '@/store/wallets'
import type { PersistedBalanceSnapshot } from '@/types/wallet'

export interface CheckAllChainsPopoverProps {
  address: string
  walletId?: string | null
  label?: string
  onClose: () => void
  onCompleted?: (rows: AllChainsCheckRow[]) => void
}

export const CheckAllChainsPopover = ({
  address,
  walletId,
  label,
  onClose,
  onCompleted,
}: CheckAllChainsPopoverProps): React.ReactElement => {
  const rpcUrls = useWalletStore(selectRpcUrls)
  const customChains = useWalletStore(selectCustomChains)
  const updateAddressBalance = useWalletStore((s) => s.updateAddressBalance)

  const [loading, setLoading] = useState<boolean>(true)
  const [rows, setRows] = useState<AllChainsCheckRow[]>([])
  const [remainingQuota, setRemainingQuota] = useState<number>(() => getHourlyChecksRemaining())

  const runAllChainsCheck = async (): Promise<void> => {
    setLoading(true)
    try {
      const results = await checkAllEvmChainsForAddress({
        address,
        rpcMap: rpcUrls,
        customChains,
      })
      setRows(results)
      setRemainingQuota(getHourlyChecksRemaining())

      await Promise.all(
        results.map(async (r) => {
          const snap: PersistedBalanceSnapshot = {
            eth: { raw: r.rawWei, formatted: r.formatted },
            usdt: { raw: '0', formatted: '0.0000' },
            usdc: { raw: '0', formatted: '0.0000' },
            symbol: r.symbol,
            status: r.status,
            endpoint: r.endpointUsed,
            blockNumber: r.blockNumber,
            checkedAt: r.checkedAt,
            ...(r.error ? { lastErrorAt: r.checkedAt } : {}),
          }
          await updateAddressBalance({
            id: walletId ?? undefined,
            chain: r.chainId,
            address,
            label,
            balance: snap,
          })
        })
      )
      onCompleted?.(results)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void runAllChainsCheck()
  }, [address])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-xl border border-slate-700 bg-slate-950 p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="h-4 w-4 text-sky-400 shrink-0" />
            <div className="min-w-0">
              <h4 className="text-xs font-semibold text-slate-100">
                Check All Enabled EVM Chains
              </h4>
              <p className="truncate font-mono text-[11px] text-sky-400" title={address}>
                {address}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300">
              Quota remaining: {remainingQuota}/60
            </span>
            <button
              type="button"
              disabled={loading || remainingQuota <= 0}
              onClick={() => void runAllChainsCheck()}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 text-sky-400 ${loading ? 'animate-spin' : ''}`} />
              <span>Re-check</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close all-chains popover"
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
            >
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
          <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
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
                    timeShort = new Date(r.checkedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })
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
                        {r.formatted} {r.symbol}
                      </td>
                      <td className="px-3 py-2 font-sans">
                        <span
                          title={r.error ?? r.endpointUsed}
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                            isPositive
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : isErr
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {r.status === 'ok' ? 'Funded' : r.status === 'zero' ? 'Zero' : r.status === 'rate_limited' ? '429 Cooldown' : 'Error'}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right text-[11px] text-slate-400 tabular-nums">
                        {timeShort}
                      </td>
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
