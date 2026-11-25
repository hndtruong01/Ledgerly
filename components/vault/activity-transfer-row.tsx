// components/vault/activity-transfer-row.tsx — Single row in Activity table with per-address From/To checkboxes, row Tx Hash checkbox, Type badge, Explain AI trigger, and PortalAddressMenu
'use client'

import { useState } from 'react'
import { Bot, Copy, ExternalLink, Eye, Search, Sparkles } from 'lucide-react'
import { Eip8117Address } from '@/components/ui/eip8117-address'
import { PortalAddressMenu, type PortalAddressMenuItem } from '@/components/ui/portal-address-menu'
import { ActivityTypeBadge } from '@/components/vault/activity-type-badge'
import type { AiExplainTarget } from '@/components/vault/ai-explain-modal'
import { LookalikeBadge } from '@/components/vault/lookalike-badge'
import { QuickUseVanityDialog } from '@/components/vault/quick-use-vanity-dialog'
import { isActionableChainAddress } from '@/lib/address-type'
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
  selected?: boolean
  onToggleSelect?: () => void
  fromSelected?: boolean
  onToggleFromSelect?: () => void
  toSelected?: boolean
  onToggleToSelect?: () => void
  onCopyText: (text: string, label: string) => void
  onAddToWatchlist: (address: string) => void
  onLookupAddress: (address: string) => void
  onExplain?: (target: AiExplainTarget) => void
}

const renderAddr = (address: string, short: boolean): React.ReactElement => {
  const clean = address.trim()
  if (clean.length < 24) return <span className="font-mono">{clean || 'Contract Creation'}</span>
  return short ? (
    <>
      <span className="md:hidden font-mono"><Eip8117Address address={clean} short /></span>
      <span className="hidden md:inline-block font-mono leading-tight break-all">
        <Eip8117Address address={clean} />
      </span>
    </>
  ) : (
    <span className="inline-block font-mono leading-tight break-all">
      <Eip8117Address address={clean} />
    </span>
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
  selected = false,
  onToggleSelect,
  fromSelected = false,
  onToggleFromSelect,
  toSelected = false,
  onToggleToSelect,
  onCopyText,
  onAddToWatchlist,
  onLookupAddress,
  onExplain,
}: ActivityTransferRowProps): React.ReactElement => {
  const isMine = direction === 'IN' || direction === 'OUT' || direction === 'SELF'
  const [quickUseAddr, setQuickUseAddr] = useState<string | null>(null)
  const fromActionable = isActionableChainAddress(tx.from, chain)
  const toActionable = Boolean(tx.to && isActionableChainAddress(tx.to, chain))

  const buildItems = (address: string, tracked: boolean): PortalAddressMenuItem[] => [
    { id: 'vanity', label: 'Quick Use → Vanity', icon: <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />, tone: 'amber', onSelect: () => setQuickUseAddr(address) },
    { id: 'copy', label: 'Copy address', icon: <Copy className="w-3.5 h-3.5 text-sky-400 shrink-0" />, onSelect: () => onCopyText(address, 'address') },
    { id: 'explorer', label: 'Open in explorer', icon: <ExternalLink className="w-3.5 h-3.5 text-emerald-400 shrink-0" />, href: getExplorerAddressUrl(chain, address) },
    { id: 'watchlist', label: tracked ? 'In watchlist' : 'Add to watchlist', icon: <Eye className="w-3.5 h-3.5 text-amber-400 shrink-0" />, disabled: tracked, onSelect: () => onAddToWatchlist(address) },
    { id: 'lookup', label: 'Look up address', icon: <Search className="w-3.5 h-3.5 text-violet-400 shrink-0" />, onSelect: () => onLookupAddress(address) },
    ...(onExplain
      ? [
          {
            id: 'explain',
            label: 'Explain with AI',
            icon: <Bot className="w-3.5 h-3.5 text-cyan-400 shrink-0" />,
            onSelect: () => onExplain({ type: 'address', title: `Address ${address.slice(0, 8)}…`, payload: { address, chain } }),
          },
        ]
      : []),
  ]

  return (
    <tr className={`transition-colors ${selected ? 'bg-sky-950/25' : isMine ? 'bg-emerald-950/25 hover:bg-emerald-950/40' : 'hover:bg-slate-900/60'}`}>
      {onToggleSelect && (
        <td className="py-2 px-1.5 sm:px-2 w-7 align-top">
          <input type="checkbox" aria-label={`Select tx row ${tx.hash}`} title="Select transaction row hash" checked={selected} onChange={onToggleSelect} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
        </td>
      )}
      <td className="py-2 px-1.5 sm:px-2 text-[10px] sm:text-xs text-slate-400 whitespace-nowrap align-top">{formatRelativeAge(tx.timestampSec)}</td>
      <td className="py-2 px-1.5 sm:px-2 text-[10px] sm:text-xs font-mono align-top">
        <div className="flex items-center gap-1 min-w-0">
          <span className="text-sky-400 truncate" title={tx.hash}>{tx.hash.slice(0, 6)}…{tx.hash.slice(-4)}</span>
          <button type="button" onClick={() => onCopyText(tx.hash, 'tx hash')} title="Copy tx hash" className="p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0"><Copy className="w-3 h-3" /></button>
          <a href={getExplorerTxUrl(chain, tx.hash)} target="_blank" rel="noopener noreferrer" title="View in explorer" className="p-0.5 text-slate-400 hover:text-sky-300 shrink-0"><ExternalLink className="w-3 h-3" /></a>
          {onExplain && (
            <button
              type="button"
              onClick={() => onExplain({ type: 'tx', title: `Transaction ${tx.hash.slice(0, 10)}…`, payload: { hash: tx.hash, blockNumber: tx.blockNumber, from: tx.from, to: tx.to, valueWei: tx.valueWei, valueEthNumeric: tx.valueEthNumeric, valueFormatted: tx.valueFormatted, symbol: tx.symbol, txType: tx.txType } })}
              title="Explain transaction with AI"
              className="p-0.5 text-slate-400 hover:text-cyan-300 cursor-pointer shrink-0"
            >
              <Bot className="w-3 h-3" />
            </button>
          )}
        </div>
      </td>
      <td className="py-2 px-1.5 sm:px-2 text-[10px] sm:text-xs align-top">
        {direction === 'IN' && <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">IN</span>}
        {direction === 'OUT' && <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-rose-500/20 text-rose-300 border border-rose-500/40">OUT</span>}
        {direction === 'SELF' && <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-slate-700/50 text-slate-300 border border-slate-600">SELF</span>}
        {direction === 'EXTERNAL' && <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-mono text-slate-500">External</span>}
      </td>
      <td className={`py-2 px-1.5 sm:px-2 text-[10px] sm:text-[11px] align-top ${fromSelected && fromActionable ? 'bg-sky-500/10' : ''}`}>
        {fromActionable ? (
          <>
            <div className="flex items-start gap-1.5">
              {onToggleFromSelect && (
                <input type="checkbox" aria-label={`Select From address ${tx.from}`} checked={fromSelected} onChange={onToggleFromSelect} className="mt-0.5 rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer shrink-0" />
              )}
              <PortalAddressMenu ariaLabel={`From actions for ${tx.from}`} items={buildItems(tx.from, isFromTracked)} menuWidth={195} triggerTitle={tx.from} triggerClassName={`text-left hover:underline cursor-pointer ${fromMineLabel ? 'text-amber-300 font-semibold' : 'text-slate-200'}`} triggerContent={renderAddr(tx.from, shortAddressesOnNarrow)} />
              <button type="button" onClick={() => onCopyText(tx.from, 'From address')} title="Copy From" className="p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0 mt-0.5"><Copy className="w-3 h-3" /></button>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <ActivityTypeBadge chain={chain} address={tx.from} compact />
              {fromMineLabel ? <span className="px-1.5 py-0.5 rounded text-[9px] font-sans font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40">Mine · {fromMineLabel}</span> : <LookalikeBadge address={tx.from} />}
            </div>
          </>
        ) : (
          <div className="flex items-center gap-1.5" title="System block reward (no sender address)">
            <input type="checkbox" disabled aria-label="Coinbase block reward (not selectable)" checked={false} className="mt-0.5 rounded border-slate-800 bg-slate-950 opacity-35 cursor-not-allowed shrink-0" />
            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono bg-amber-500/10 text-amber-300/90 border border-amber-500/25">{tx.from || 'Coinbase'}</span>
          </div>
        )}
      </td>
      <td className={`py-2 px-1.5 sm:px-2 text-[10px] sm:text-[11px] align-top ${toSelected && toActionable ? 'bg-emerald-500/10' : ''}`}>
        {tx.to && toActionable ? (
          <>
            <div className="flex items-start gap-1.5">
              {onToggleToSelect && (
                <input type="checkbox" aria-label={`Select To address ${tx.to}`} checked={toSelected} onChange={onToggleToSelect} className="mt-0.5 rounded border-slate-700 bg-slate-950 text-emerald-400 cursor-pointer shrink-0" />
              )}
              <PortalAddressMenu ariaLabel={`To actions for ${tx.to}`} items={buildItems(tx.to, isToTracked)} menuWidth={195} triggerTitle={tx.to} triggerClassName={`text-left hover:underline cursor-pointer ${toMineLabel ? 'text-emerald-300 font-semibold' : 'text-slate-200'}`} triggerContent={renderAddr(tx.to, shortAddressesOnNarrow)} />
              <button type="button" onClick={() => onCopyText(tx.to, 'To address')} title="Copy To" className="p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0 mt-0.5"><Copy className="w-3 h-3" /></button>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <ActivityTypeBadge chain={chain} address={tx.to} compact />
              {toMineLabel ? <span className="px-1.5 py-0.5 rounded text-[9px] font-sans font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">Mine · {toMineLabel}</span> : <LookalikeBadge address={tx.to} />}
            </div>
          </>
        ) : (
          <span className="text-violet-300 text-[10px] font-mono">Contract Creation</span>
        )}
      </td>
      <td className="py-2 px-1.5 sm:px-2 text-right font-mono text-[10px] sm:text-xs font-semibold text-emerald-300 tabular-nums whitespace-nowrap align-top">
        {tx.valueFormatted} <span className="text-slate-400 font-normal">{tx.symbol}</span>
      </td>
      <td className="py-2 px-1.5 sm:px-2 text-[10px] sm:text-xs align-top">
        <span className={`inline-block px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] font-medium whitespace-nowrap ${tx.txType === 'eth_transfer' ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30' : 'bg-violet-500/15 text-violet-300 border border-violet-500/30'}`}>
          {tx.txType === 'eth_transfer' ? (chain === 'bitcoin' ? 'BTC transfer' : 'Native transfer') : 'Contract call'}
        </span>
      </td>
      <td className="py-2 px-1.5 sm:px-2 text-right font-mono text-[10px] sm:text-xs text-slate-400 tabular-nums whitespace-nowrap align-top">
        {tx.gasPriceGwei}
        {quickUseAddr && (
          <QuickUseVanityDialog
            address={quickUseAddr}
            chain={chain}
            isOpen={Boolean(quickUseAddr)}
            onClose={() => setQuickUseAddr(null)}
          />
        )}
      </td>
    </tr>
  )
}
