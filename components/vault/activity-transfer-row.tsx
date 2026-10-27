// components/vault/activity-transfer-row.tsx — Single row in the Activity transfers table with full 42-char two-line monospace addresses, Direction badge, label chip, copy button, and address menu
'use client'

import { useState } from 'react'
import { Copy, ExternalLink, Eye, Search } from 'lucide-react'
import { LookalikeBadge } from '@/components/vault/lookalike-badge'
import { type ActivityTransferItem, formatRelativeAge, getExplorerAddressUrl, getExplorerTxUrl } from '@/lib/activity-rpc'

export type TransferRowDirection = 'IN' | 'OUT' | 'SELF' | 'EXTERNAL'

interface ActivityTransferRowProps {
  tx: ActivityTransferItem
  chain: string
  direction: TransferRowDirection
  fromMineLabel: string | null
  toMineLabel: string | null
  isFromTracked: boolean
  isToTracked: boolean
  shortAddressesOnNarrow: boolean
  onCopyText: (text: string, label: string) => void
  onAddToWatchlist: (address: string) => void
  onLookupAddress: (address: string) => void
}

const renderTwoLineAddress = (address: string, shortAddressesOnNarrow: boolean): React.ReactElement => {
  const clean = address.trim()
  if (clean.length < 42) {
    return <span className="font-mono">{clean || 'Contract Creation'}</span>
  }
  const line1 = clean.slice(0, 21)
  const line2 = clean.slice(21, 42)
  return (
    <>
      {shortAddressesOnNarrow ? (
        <>
          <span className="md:hidden font-mono">{clean.slice(0, 8)}…{clean.slice(-6)}</span>
          <span className="hidden md:inline-block font-mono leading-tight break-all">
            <span className="block">{line1}</span>
            <span className="block">{line2}</span>
          </span>
        </>
      ) : (
        <span className="inline-block font-mono leading-tight break-all">
          <span className="block">{line1}</span>
          <span className="block">{line2}</span>
        </span>
      )}
    </>
  )
}

export const ActivityTransferRow = ({
  tx,
  chain,
  direction,
  fromMineLabel,
  toMineLabel,
  isFromTracked,
  isToTracked,
  shortAddressesOnNarrow,
  onCopyText,
  onAddToWatchlist,
  onLookupAddress,
}: ActivityTransferRowProps): React.ReactElement => {
  const [openMenuFor, setOpenMenuFor] = useState<'from' | 'to' | null>(null)
  const isMine = direction === 'IN' || direction === 'OUT' || direction === 'SELF'

  const renderAddressMenu = (address: string, side: 'from' | 'to', alreadyTracked: boolean): React.ReactElement | null => {
    if (openMenuFor !== side || !address) return null
    return (
      <div
        role="menu"
        className="absolute left-0 top-full mt-1 z-30 w-44 rounded-md border border-slate-700 bg-slate-950 p-1 shadow-xl text-[11px] font-sans"
        onMouseLeave={() => setOpenMenuFor(null)}
      >
        <button
          type="button"
          onClick={() => { onCopyText(address, 'address'); setOpenMenuFor(null) }}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-left text-slate-200 hover:bg-slate-800 cursor-pointer"
        >
          <Copy className="w-3 h-3 text-sky-400 shrink-0" />
          <span>Copy</span>
        </button>
        <a
          href={getExplorerAddressUrl(chain, address)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => setOpenMenuFor(null)}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-left text-slate-200 hover:bg-slate-800"
        >
          <ExternalLink className="w-3 h-3 text-emerald-400 shrink-0" />
          <span>Open in explorer</span>
        </a>
        <button
          type="button"
          disabled={alreadyTracked}
          onClick={() => { onAddToWatchlist(address); setOpenMenuFor(null) }}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-left text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
        >
          <Eye className="w-3 h-3 text-amber-400 shrink-0" />
          <span>{alreadyTracked ? 'In watchlist' : 'Add to watchlist'}</span>
        </button>
        <button
          type="button"
          onClick={() => { onLookupAddress(address); setOpenMenuFor(null) }}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-left text-slate-200 hover:bg-slate-800 cursor-pointer"
        >
          <Search className="w-3 h-3 text-violet-400 shrink-0" />
          <span>Look up</span>
        </button>
      </div>
    )
  }

  return (
    <tr className={`transition-colors ${isMine ? 'bg-emerald-950/25 hover:bg-emerald-950/40' : 'hover:bg-slate-900/60'}`}>
      <td className="py-2 px-1.5 sm:px-2 text-[10px] sm:text-xs text-slate-400 whitespace-nowrap align-top">
        {formatRelativeAge(tx.timestampSec)}
      </td>

      <td className="py-2 px-1.5 sm:px-2 text-[10px] sm:text-xs font-mono align-top">
        <div className="flex items-center gap-1 min-w-0">
          <span className="text-sky-400 truncate" title={tx.hash}>
            {tx.hash.slice(0, 6)}…{tx.hash.slice(-4)}
          </span>
          <button
            type="button"
            onClick={() => onCopyText(tx.hash, 'tx hash')}
            title="Copy transaction hash"
            className="p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0"
          >
            <Copy className="w-3 h-3" />
          </button>
          <a
            href={getExplorerTxUrl(chain, tx.hash)}
            target="_blank"
            rel="noopener noreferrer"
            title="View transaction in block explorer"
            className="p-0.5 text-slate-400 hover:text-sky-300 shrink-0"
          >
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </td>

      <td className="py-2 px-1.5 sm:px-2 text-[10px] sm:text-xs align-top">
        {direction === 'IN' && (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
            IN
          </span>
        )}
        {direction === 'OUT' && (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-rose-500/20 text-rose-300 border border-rose-500/40">
            OUT
          </span>
        )}
        {direction === 'SELF' && (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-slate-700/50 text-slate-300 border border-slate-600">
            SELF
          </span>
        )}
        {direction === 'EXTERNAL' && (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono text-slate-500">
            External
          </span>
        )}
      </td>

      <td className="py-2 px-1.5 sm:px-2 text-[10px] sm:text-[11px] relative align-top">
        <div className="flex items-start gap-1">
          <button
            type="button"
            onClick={() => setOpenMenuFor(openMenuFor === 'from' ? null : 'from')}
            title={tx.from}
            className={`text-left hover:underline cursor-pointer ${fromMineLabel ? 'text-amber-300 font-semibold' : 'text-slate-200'}`}
          >
            {renderTwoLineAddress(tx.from, shortAddressesOnNarrow)}
          </button>
          <button
            type="button"
            onClick={() => onCopyText(tx.from, 'From address')}
            title="Copy From address"
            className="p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0 mt-0.5"
          >
            <Copy className="w-3 h-3" />
          </button>
        </div>
        {fromMineLabel ? (
          <span className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-sans font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40">
            Mine · {fromMineLabel}
          </span>
        ) : (
          <div className="mt-1"><LookalikeBadge address={tx.from} /></div>
        )}
        {renderAddressMenu(tx.from, 'from', isFromTracked)}
      </td>

      <td className="py-2 px-1.5 sm:px-2 text-[10px] sm:text-[11px] relative align-top">
        {tx.to ? (
          <>
            <div className="flex items-start gap-1">
              <button
                type="button"
                onClick={() => setOpenMenuFor(openMenuFor === 'to' ? null : 'to')}
                title={tx.to}
                className={`text-left hover:underline cursor-pointer ${toMineLabel ? 'text-emerald-300 font-semibold' : 'text-slate-200'}`}
              >
                {renderTwoLineAddress(tx.to, shortAddressesOnNarrow)}
              </button>
              <button
                type="button"
                onClick={() => onCopyText(tx.to, 'To address')}
                title="Copy To address"
                className="p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0 mt-0.5"
              >
                <Copy className="w-3 h-3" />
              </button>
            </div>
            {toMineLabel ? (
              <span className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-sans font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                Mine · {toMineLabel}
              </span>
            ) : (
              <div className="mt-1"><LookalikeBadge address={tx.to} /></div>
            )}
            {renderAddressMenu(tx.to, 'to', isToTracked)}
          </>
        ) : (
          <span className="text-violet-300 text-[10px] font-mono">Contract Creation</span>
        )}
      </td>

      <td className="py-2 px-1.5 sm:px-2 text-right font-mono text-[10px] sm:text-xs font-semibold text-emerald-300 tabular-nums whitespace-nowrap align-top">
        {tx.valueFormatted} <span className="text-slate-400 font-normal">{tx.symbol}</span>
      </td>

      <td className="py-2 px-1.5 sm:px-2 text-[10px] sm:text-xs align-top">
        <span
          className={`inline-block px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] font-medium whitespace-nowrap ${
            tx.txType === 'eth_transfer'
              ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
              : 'bg-violet-500/15 text-violet-300 border border-violet-500/30'
          }`}
        >
          {tx.txType === 'eth_transfer' ? 'ETH transfer' : 'Contract call'}
        </span>
      </td>

      <td className="py-2 px-1.5 sm:px-2 text-right font-mono text-[10px] sm:text-xs text-slate-400 tabular-nums whitespace-nowrap align-top">
        {tx.gasPriceGwei}
      </td>
    </tr>
  )
}
