// components/vault/batch-generator-row.tsx — Memoized Wordlist row using shared CompactAddressView, CompactSecretView, and PortalAddressMenu
'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, ExternalLink, Eye, EyeOff, Layers, PlusCircle, RefreshCw, Trash2 } from 'lucide-react'
import { PortalAddressMenu, type PortalAddressMenuItem } from '@/components/ui/portal-address-menu'
import { ActivityTypeBadge } from '@/components/vault/activity-type-badge'
import { CompactAddressView } from '@/components/vault/compact-address-view'
import { CompactSecretView } from '@/components/vault/compact-secret-view'
import { hasPositiveBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
import { getExplorerAddressUrl } from '@/lib/activity-rpc'
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { getChainRegistryEntry } from '@/lib/chains/registry'
import type { BitcoinAddressType, ChainConfig, ChainFamily } from '@/types/wallet'

export interface BatchResultRowProps {
  item: GeneratedWalletResult; chainFamily?: ChainFamily; addressType?: BitcoinAddressType
  defaultChain: string; evmChains: ChainConfig[]; chainSymbol: string; balance?: RowBalanceState
  chainBalancesMap?: Record<string, RowBalanceState>; showBalance: boolean; isSelected: boolean
  isSaved: boolean; isSaveFailed?: boolean; isRevealed: boolean; isGeneratorRunning?: boolean; hourlyRemaining: number
  onToggleSelect: (index: number) => void; onToggleReveal: (index: number) => void; onHideReveal: () => void
  onCheckRow: (item: GeneratedWalletResult, targetChain?: string) => void
  onCheckAllChains: (item: GeneratedWalletResult) => void
  onCopyAddress: (address: string, index: number) => void
  onCopySeed: (item: GeneratedWalletResult) => void
  onSaveRow: (item: GeneratedWalletResult) => void
  onDeleteRow: (index: number) => void
}

const formatBalanceCell = (balance: RowBalanceState | undefined, symbol: string, isBitcoin: boolean): { dotClass: string; nativeText: string; tooltip: string } => {
  const zeroFmt = isBitcoin ? '0.00000000' : '0.0000'
  if (!balance || (balance.status === 'Not checked' && balance.eth === null)) return { dotClass: 'bg-slate-500', nativeText: `— ${symbol}`, tooltip: `${symbol}: — | Endpoint: Not checked | Last checked: Never` }
  const ethNum = parseFloat(balance.eth || '0') || 0, usdtNum = parseFloat(balance.usdt || '0') || 0, usdcNum = parseFloat(balance.usdc || '0') || 0
  const funded = ethNum > 0 || usdtNum > 0 || usdcNum > 0, isError = balance.status === 'Rate limited' || balance.status === 'Offline'
  const tooltip = `${symbol}: ${balance.eth ?? zeroFmt} | Endpoint: ${balance.endpointUsed ?? 'N/A'}${isError && balance.errorTooltip ? ` | Error: ${balance.errorTooltip}` : ''} | Last checked: ${balance.updatedAt ? new Date(balance.updatedAt).toLocaleTimeString() : 'Never'}`
  const nativeText = balance.eth !== null ? `${balance.eth} ${symbol}` : `Err ${symbol}`
  if (isError) return { dotClass: 'bg-rose-500', nativeText, tooltip }
  if (balance.isStale) return { dotClass: 'bg-amber-400', nativeText, tooltip }
  if (funded) return { dotClass: 'bg-emerald-400', nativeText, tooltip }
  return { dotClass: 'bg-white', nativeText: `${balance.eth ?? zeroFmt} ${symbol}`, tooltip }
}

export const BatchResultRow = React.memo(function BatchResultRow({
  item, chainFamily = 'evm', addressType = 'p2wpkh', defaultChain, evmChains, balance, chainBalancesMap, showBalance, isSelected, isSaved, isSaveFailed = false, isRevealed, isGeneratorRunning = false, hourlyRemaining,
  onToggleSelect, onToggleReveal, onHideReveal, onCheckRow, onCheckAllChains, onCopyAddress, onCopySeed, onSaveRow, onDeleteRow,
}: BatchResultRowProps): React.ReactElement {
  const [rowChain, setRowChain] = useState<string>(defaultChain)

  useEffect(() => { setRowChain(defaultChain) }, [defaultChain])

  const effectiveFamily = item.chainFamily ?? chainFamily, isBitcoin = effectiveFamily === 'bitcoin', isEvm = effectiveFamily === 'evm'
  const activeChainKey = isEvm ? rowChain : (item.chainSlug ?? defaultChain ?? effectiveFamily), entry = getChainRegistryEntry(activeChainKey, evmChains)
  const activeSymbol = entry.symbol, resolvedAddrType = item.addressType ?? addressType
  const activeBalance = chainBalancesMap?.[`${activeChainKey}:${item.address.toLowerCase()}`] ?? balance
  const isFunded = hasPositiveBalance(activeBalance), isMatched = Boolean(item.matchedTarget)
  const isRawKey = item.secretType === 'private-key', isChecking = Boolean(activeBalance?.isRefreshing)
  const balDisplay = formatBalanceCell(activeBalance, activeSymbol, isBitcoin)
  const secretBadgeLabel = isRawKey ? (isBitcoin ? 'WIF' : effectiveFamily === 'solana' ? 'Base58' : activeChainKey === 'sui' ? 'Bech32' : 'Key') : 'Seed'
  const chainBadgeLabel = isBitcoin ? `BTC · ${resolvedAddrType}` : `${entry.name} · ${activeSymbol}`
  const checkAllMenuItem: PortalAddressMenuItem = { id: 'check-all', label: 'Check all chains', icon: <Layers className="w-3.5 h-3.5 text-emerald-400 shrink-0" />, tone: 'emerald', onSelect: () => onCheckAllChains(item) }
  const saveMenuItem: PortalAddressMenuItem = isSaved
    ? { id: 'saved-link', label: 'Saved (View Wallets)', icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />, tone: 'emerald', href: '/wallets' }
    : { id: 'save-row', label: 'Save to Wallets', icon: <PlusCircle className="w-3.5 h-3.5 text-sky-400 shrink-0" />, tone: 'sky', onSelect: () => onSaveRow(item) }

  const menuItems: PortalAddressMenuItem[] = [
    ...(isEvm ? [checkAllMenuItem] : []),
    { id: 'copy-addr', label: 'Copy address', onSelect: () => onCopyAddress(item.address, item.index) },
    { id: 'explorer', label: `Open in ${entry.name} Explorer`, icon: <ExternalLink className="w-3.5 h-3.5 text-sky-400 shrink-0" />, tone: 'sky', href: getExplorerAddressUrl(activeChainKey, item.address) },
    { id: 'reveal', label: isRevealed ? 'Hide' : `Reveal ${secretBadgeLabel}`, icon: isRevealed ? <EyeOff className="w-3.5 h-3.5 shrink-0" /> : <Eye className="w-3.5 h-3.5 shrink-0" />, tone: 'amber', onSelect: () => onToggleReveal(item.index) },
    { id: 'copy-secret', label: `Copy ${secretBadgeLabel.toLowerCase()}`, onSelect: () => onCopySeed(item) },
    saveMenuItem,
    { id: 'delete', label: 'Delete row', icon: <Trash2 className="w-3.5 h-3.5 shrink-0" />, tone: 'rose', dividerBefore: true, onSelect: () => onDeleteRow(item.index) },
  ]

  return (
    <tr className={`h-11 scroll-mt-36 transition-colors motion-reduce:transition-none ${isMatched ? 'bg-emerald-950/45 hover:bg-emerald-950/60' : isFunded ? 'bg-emerald-950/25 hover:bg-emerald-950/40' : isSelected ? 'bg-sky-950/20 hover:bg-slate-800/50' : 'hover:bg-slate-800/40'}`}>
      <td className="py-2 px-1.5 sm:px-2.5 w-7 sm:w-9 align-middle">
        <input type="checkbox" aria-label={`Select wallet #${item.index}`} checked={isSelected} onChange={() => onToggleSelect(item.index)} className="rounded border-slate-700 bg-slate-900 text-sky-500 cursor-pointer" />
      </td>
      <td className="py-2 px-1 sm:px-2 w-10 sm:w-14 text-slate-400 font-mono tabular-nums text-[11px] sm:text-xs whitespace-nowrap truncate align-middle">
        <span>#{item.index}</span>{isMatched && <span className="ml-1 text-[9px] font-bold text-emerald-300">★</span>}
      </td>
      <td className="py-2 px-1.5 sm:px-2.5 font-mono text-[11px] sm:text-xs text-sky-400 align-middle">
        <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap min-w-0">
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-sans font-semibold rounded border border-slate-700 bg-slate-900 text-slate-200 shrink-0">
            <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
            <span>{chainBadgeLabel}</span>
          </span>
          <CompactAddressView address={item.address} copyable />
          <ActivityTypeBadge chain={activeChainKey} address={item.address} compact />
          {item.syncStatus === 'Saved' || isSaved ? (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-emerald-500/40 bg-emerald-950/60 text-[10px] font-sans font-semibold text-emerald-300 shrink-0">
              <CheckCircle2 className="w-2.5 h-2.5 text-emerald-400 shrink-0" /><span>Saved</span>
              {isSaved && <Link href="/wallets" className="underline text-sky-300 hover:text-sky-200 ml-0.5">Wallets</Link>}
            </span>
          ) : item.syncStatus === 'Pending' ? (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-sky-500/40 bg-sky-950/60 text-[10px] font-sans font-semibold text-sky-300 shrink-0">
              <RefreshCw className="w-2.5 h-2.5 text-sky-400 animate-spin shrink-0" /><span>Pending</span>
            </span>
          ) : isSaveFailed || item.syncStatus === 'Not saved, retry' || item.syncStatus === 'Local only' ? (
            <span className="inline-flex items-center gap-1 shrink-0">
              <span title="Warning: Closing this tab loses this unsaved key" className="px-1.5 py-0.5 rounded border border-rose-500/40 bg-rose-950/60 text-[10px] font-sans font-semibold text-rose-300">Not saved, retry</span>
              <button type="button" onClick={() => onSaveRow(item)} className="px-1.5 py-0.5 rounded border border-amber-500/50 bg-amber-500/20 text-[10px] font-sans font-semibold text-amber-200 hover:bg-amber-500/30 cursor-pointer">Retry</button>
            </span>
          ) : null}
        </div>
      </td>
      {showBalance && (
        <td className="py-2 px-1.5 sm:px-2.5 min-w-[125px] font-mono text-[11px] sm:text-xs tabular-nums align-middle">
          <div className="flex items-center justify-between gap-1.5 min-w-0">
            <div title={balDisplay.tooltip} className="inline-flex items-center gap-1.5 min-w-0 cursor-help truncate">
              <span className={`w-2 h-2 rounded-full shrink-0 ${balDisplay.dotClass}`} />
              <span className={`truncate ${isFunded ? 'text-emerald-300 font-semibold' : activeBalance?.isStale ? 'text-amber-200' : 'text-slate-200'}`}>{balDisplay.nativeText}</span>
            </div>
            {isEvm && (
              <select aria-label={`Select chain to check for wallet #${item.index}`} value={rowChain} onChange={(e) => setRowChain(e.target.value)} className="min-h-[44px] sm:min-h-0 sm:h-6 max-w-[90px] sm:max-w-[78px] rounded border border-slate-700 bg-slate-950 px-1 text-base sm:text-[10px] font-mono text-slate-200 focus:border-sky-500 focus:outline-none cursor-pointer shrink-0">
                {evmChains.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>)}
              </select>
            )}
          </div>
        </td>
      )}
      <td className="py-2 px-1.5 sm:px-2.5 font-mono text-[11px] sm:text-xs align-middle">
        <CompactSecretView
          secret={item.phrase}
          secretType={isRawKey ? 'key' : 'seed'}
          isRevealed={isRevealed}
          onToggleReveal={() => onToggleReveal(item.index)}
          onHide={onHideReveal}
        />
      </td>
      <td className="py-2 px-1.5 sm:px-2.5 text-right whitespace-nowrap align-middle">
        <div className="inline-flex items-center justify-end gap-1 shrink-0">
          <button type="button" disabled={isChecking || isGeneratorRunning || hourlyRemaining <= 0} onClick={() => onCheckRow(item, activeChainKey)} title={balDisplay.tooltip} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-sans font-medium text-slate-200 bg-slate-950 border border-slate-700 rounded hover:bg-slate-800 disabled:opacity-40 shrink-0 cursor-pointer">
            <RefreshCw className={`w-3 h-3 text-sky-400 shrink-0 ${isChecking ? 'animate-spin' : ''}`} /><span>Check</span>
          </button>
          <PortalAddressMenu ariaLabel={`Actions for wallet #${item.index}`} items={menuItems} menuWidth={204} />
        </div>
      </td>
    </tr>
  )
})
