// components/vault/batch-generator-row.tsx — Memoized row for batch generated wallets with ETH/USDT/USDC balances, status badge, and funded highlight
'use client'

import React from 'react'
import { Check, Copy, Eye, EyeOff } from 'lucide-react'
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { hasPositiveBalance, type RowBalanceState, type ShortBalanceStatus } from '@/components/vault/wallet-balance-types'

interface BatchResultRowProps {
  item: GeneratedWalletResult
  balance?: RowBalanceState
  isSelected: boolean
  isRevealed: boolean
  isCopied: boolean
  onToggleSelect: (index: number) => void
  onToggleReveal: (index: number) => void
  onCopy: (item: GeneratedWalletResult) => void
}

const FOCUS_RING =
  'transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70'

const getStatusClasses = (status: ShortBalanceStatus): string => {
  if (status === 'OK') return 'text-emerald-400 bg-emerald-950/40 border-emerald-800/60'
  if (status === 'Rate limited') return 'text-amber-400 bg-amber-950/40 border-amber-800/60'
  if (status === 'Offline') return 'text-rose-400 bg-rose-950/40 border-rose-800/60'
  return 'text-slate-400 bg-slate-900 border-slate-800'
}

const formatTimeOnly = (iso: string | null | undefined): string => {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  } catch {
    return '—'
  }
}

export const BatchResultRow = React.memo(function BatchResultRow({
  item,
  balance,
  isSelected,
  isRevealed,
  isCopied,
  onToggleSelect,
  onToggleReveal,
  onCopy,
}: BatchResultRowProps): React.ReactElement {
  const isFunded = hasPositiveBalance(balance)
  const status: ShortBalanceStatus = balance?.status ?? 'Not checked'
  const isStale = Boolean(balance?.isStale)

  return (
    <tr
      className={`h-10 hover:bg-slate-800/40 transition-colors motion-reduce:transition-none ${
        isFunded
          ? 'bg-emerald-950/30 border-l-2 border-l-emerald-400'
          : isSelected
            ? 'bg-sky-950/20'
            : ''
      }`}
    >
      <td className="py-2 px-3 w-10">
        <input
          type="checkbox"
          aria-label={`Select wallet #${item.index}`}
          checked={isSelected}
          onChange={() => onToggleSelect(item.index)}
          className={`rounded border-slate-700 bg-slate-900 text-sky-500 cursor-pointer ${FOCUS_RING}`}
        />
      </td>
      <td className="py-2 px-3 w-20 text-slate-400 font-mono tabular-nums text-xs whitespace-nowrap">
        <span>#{item.index}</span>
        {isFunded && (
          <span className="ml-1.5 inline-block px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 rounded">
            Funded
          </span>
        )}
      </td>
      <td className="py-2 px-3 text-sky-400 select-all font-mono text-xs truncate max-w-[160px] sm:max-w-[200px]">
        {item.address}
      </td>
      <td className={`py-2 px-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap ${isFunded ? 'text-emerald-300 font-semibold' : isStale ? 'text-slate-400' : 'text-slate-200'}`}>
        {balance?.eth ?? '—'}
      </td>
      <td className={`py-2 px-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap ${isFunded ? 'text-emerald-300 font-semibold' : isStale ? 'text-slate-400' : 'text-slate-200'}`}>
        {balance?.usdt ?? '—'}
      </td>
      <td className={`py-2 px-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap ${isFunded ? 'text-emerald-300 font-semibold' : isStale ? 'text-slate-400' : 'text-slate-200'}`}>
        {balance?.usdc ?? '—'}
      </td>
      <td className="py-2 px-2.5 whitespace-nowrap">
        <div className="inline-flex items-center gap-1">
          <span
            title={balance?.errorTooltip ?? status}
            className={`inline-block px-2 py-0.5 text-[11px] font-mono border rounded cursor-help ${getStatusClasses(status)}`}
          >
            {balance?.isRefreshing ? 'Checking…' : status}
          </span>
          {isStale && (
            <span
              title="Displayed balance is from cache/previous check and may be stale"
              className="inline-block px-1.5 py-0.5 text-[10px] font-mono text-amber-300 bg-amber-950/50 border border-amber-700/60 rounded"
            >
              Stale
            </span>
          )}
        </div>
      </td>
      <td className="py-2 px-2.5 font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
        {formatTimeOnly(balance?.updatedAt)}
      </td>
      <td className="py-2 px-3 text-slate-300 font-mono text-xs min-w-[180px]">
        <span className={isRevealed ? 'text-amber-200 select-all' : 'text-slate-600 select-none'}>
          {isRevealed ? item.phrase : item.phrase.split(' ').map(() => '••••').join(' ')}
        </span>
      </td>
      <td className="py-2 px-3 text-right w-36 whitespace-nowrap">
        <div className="inline-flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => onToggleReveal(item.index)}
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-slate-300 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer ${FOCUS_RING}`}
            title={isRevealed ? 'Hide seed phrase' : 'Show seed phrase'}
          >
            {isRevealed ? <EyeOff className="w-3 h-3 text-amber-400" /> : <Eye className="w-3 h-3 text-slate-400" />}
            <span>{isRevealed ? 'Hide' : 'Show'}</span>
          </button>
          <button
            type="button"
            onClick={() => onCopy(item)}
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-slate-300 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer ${FOCUS_RING}`}
          >
            {isCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{isCopied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </td>
    </tr>
  )
})


