// components/vault/balance-row.tsx — Single address balance row with token columns, endpoint, block, and latency
'use client'

import { AlertCircle, RefreshCw } from 'lucide-react'
import type { AddressChainBalanceRow, ChainConfig, Erc20TokenConfig } from '@/types/wallet'

export interface TargetEntry {
  rowKey: string
  targetId: string
  label: string
  address: string
  chain: string
}

export interface BalanceRowProps {
  target: TargetEntry
  chainMeta: ChainConfig
  tokens: Erc20TokenConfig[]
  row?: AddressChainBalanceRow
  selected?: boolean
  onToggleSelect?: (rowKey: string) => void
  onRefresh: (target: TargetEntry) => void
}

export const BalanceRow = ({
  target,
  chainMeta,
  tokens,
  row,
  selected = false,
  onToggleSelect,
  onRefresh,
}: BalanceRowProps): React.ReactElement => {
  const isLoading = row?.status === 'loading'
  const isError = row?.status === 'error'

  const cleanEndpoint = row?.endpointUsed
    ? row.endpointUsed.replace(/^https?:\/\//, '').split('/')[0]
    : null

  return (
    <tr className={`hover:bg-slate-900/80 transition-colors border-b border-slate-800/80 ${selected ? 'bg-sky-950/20' : ''}`}>
      {onToggleSelect && (
        <td className="py-3 px-2.5 sm:px-3 w-8 sm:w-9">
          <input type="checkbox" aria-label={`Select ${target.label}`} checked={selected} onChange={() => onToggleSelect(target.rowKey)} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
        </td>
      )}
      <td className="py-3 px-3 sm:px-4 font-medium text-slate-100 max-w-[160px] truncate" title={target.label}>
        {target.label}
      </td>
      <td className="py-3 px-2.5 sm:px-3 text-xs text-slate-300 whitespace-nowrap">
        {chainMeta.name}
      </td>
      <td className="py-3 px-3 sm:px-4 font-mono text-xs text-sky-400 tabular-nums max-w-[180px] truncate" title={target.address}>
        <span className="xl:hidden">{target.address.slice(0, 8)}…{target.address.slice(-6)}</span>
        <span className="hidden xl:inline">{target.address}</span>
      </td>
      <td className="py-3 px-3 sm:px-4 text-right font-mono text-sm tabular-nums whitespace-nowrap">
        {isLoading ? (
          <span className="text-slate-500 text-xs">Querying...</span>
        ) : row?.status === 'success' && row.nativeFormatted ? (
          <span className="text-slate-100 font-semibold">
            {row.nativeFormatted} {row.nativeSymbol}
          </span>
        ) : (
          <span className="text-slate-500">— {chainMeta.symbol}</span>
        )}
      </td>

      {tokens.map((tok) => {
        const tb = row?.tokenBalances?.find(
          (b) => b.tokenId === tok.id || b.contractAddress.toLowerCase() === tok.contractAddress.toLowerCase()
        )
        return (
          <td key={tok.id} className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
            {isLoading ? (
              <span className="text-slate-600 text-xs">...</span>
            ) : tb?.error ? (
              <span className="text-rose-400 font-medium" title={tb.error}>
                ERR
              </span>
            ) : tb?.formatted ? (
              <span className="text-slate-200 font-medium">{tb.formatted}</span>
            ) : (
              <span className="text-slate-600">—</span>
            )}
          </td>
        )
      })}

      <td className="hidden lg:table-cell py-3 px-3 text-xs font-mono tabular-nums">
        {cleanEndpoint ? (
          <div className="space-y-0.5">
            <span className="text-slate-300 font-medium text-[11px]">{cleanEndpoint}</span>
            {row?.latencyMs !== undefined && row?.latencyMs !== null && (
              <span className="block text-[10px] text-slate-500">{row.latencyMs}ms</span>
            )}
          </div>
        ) : (
          <span className="text-slate-600">—</span>
        )}
      </td>
      <td className="hidden lg:table-cell py-3 px-3 text-xs font-mono tabular-nums">
        {row?.blockNumber ? (
          <span className="text-emerald-400 text-xs">#{row.blockNumber}</span>
        ) : (
          <span className="text-slate-600">—</span>
        )}
      </td>
      <td className="py-3 px-2.5 sm:px-3 text-xs">
        {isLoading ? (
          <span className="text-sky-400 text-xs">Checking...</span>
        ) : isError ? (
          <div className="flex items-start gap-1 text-rose-400 max-w-[160px]">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span className="text-[11px] leading-tight break-words">{row.error}</span>
          </div>
        ) : row?.status === 'success' ? (
          <span className="text-emerald-400 font-mono text-xs">Verified 0x1</span>
        ) : (
          <span className="text-slate-500 text-xs">Pending</span>
        )}
      </td>
      <td className="py-3 px-3 sm:px-4 text-right whitespace-nowrap">
        <button
          type="button"
          disabled={isLoading}
          onClick={() => onRefresh(target)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 disabled:opacity-40 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3 h-3 shrink-0 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </td>
    </tr>
  )
}
