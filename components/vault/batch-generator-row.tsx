// components/vault/batch-generator-row.tsx — Memoized Wordlist row with per-row chain selector next to Check, "Check all chains" menu action, native symbol Balance cell, and 15s Reveal
'use client'

import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Check, CheckCircle2, Copy, Eye, EyeOff, Layers, MoreHorizontal, PlusCircle, RefreshCw, Trash2 } from 'lucide-react'
import { RowSecretRevealPanel } from '@/components/vault/row-secret-reveal-panel'
import { hasPositiveBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
import type { GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { getChainRegistryEntry } from '@/lib/chains/registry'
import type { BitcoinAddressType, ChainConfig, ChainFamily } from '@/types/wallet'

export interface BatchResultRowProps {
  item: GeneratedWalletResult; chainFamily?: ChainFamily; addressType?: BitcoinAddressType
  defaultChain: string; evmChains: ChainConfig[]; chainSymbol: string; balance?: RowBalanceState
  chainBalancesMap?: Record<string, RowBalanceState>; showBalance: boolean; isSelected: boolean
  isSaved: boolean; isRevealed: boolean; isGeneratorRunning?: boolean; hourlyRemaining: number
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
  item, chainFamily = 'evm', addressType = 'p2wpkh', defaultChain, evmChains, balance, chainBalancesMap, showBalance, isSelected, isSaved, isRevealed, isGeneratorRunning = false, hourlyRemaining,
  onToggleSelect, onToggleReveal, onHideReveal, onCheckRow, onCheckAllChains, onCopyAddress, onCopySeed, onSaveRow, onDeleteRow,
}: BatchResultRowProps): React.ReactElement {
  const [menuOpen, setMenuOpen] = useState<boolean>(false), [addrCopied, setAddrCopied] = useState<boolean>(false)
  const [rowChain, setRowChain] = useState<string>(defaultChain)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => { setRowChain(defaultChain) }, [defaultChain])

  const effectiveFamily = item.chainFamily ?? chainFamily
  const isBitcoin = effectiveFamily === 'bitcoin'
  const isEvm = effectiveFamily === 'evm'
  const activeChainKey = isEvm ? rowChain : effectiveFamily
  const entry = getChainRegistryEntry(activeChainKey, evmChains)
  const activeSymbol = entry.symbol
  const resolvedAddrType = item.addressType ?? addressType
  const activeBalance = chainBalancesMap?.[`${activeChainKey}:${item.address.toLowerCase()}`] ?? balance
  const isFunded = hasPositiveBalance(activeBalance), isMatched = Boolean(item.matchedTarget)
  const isRawKey = item.secretType === 'private-key', isChecking = Boolean(activeBalance?.isRefreshing)
  const balDisplay = formatBalanceCell(activeBalance, activeSymbol, isBitcoin)
  const secretBadgeLabel = isRawKey ? (isBitcoin ? 'WIF' : effectiveFamily === 'solana' ? 'Base58' : 'Key') : 'Seed'
  const chainBadgeLabel = isBitcoin ? `BTC · ${resolvedAddrType}` : `${entry.name} · ${activeSymbol}`

  useEffect(() => {
    if (!menuOpen) return
    const handleOutside = (e: MouseEvent): void => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false) }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [menuOpen])

  const handleCopyAddrClick = (): void => { onCopyAddress(item.address, item.index); setAddrCopied(true); setTimeout(() => setAddrCopied(false), 1200) }

  return (
    <>
      <tr className={`h-11 scroll-mt-36 transition-colors motion-reduce:transition-none ${isMatched ? 'bg-emerald-950/45 hover:bg-emerald-950/60' : isFunded ? 'bg-emerald-950/25 hover:bg-emerald-950/40' : isSelected ? 'bg-sky-950/20 hover:bg-slate-800/50' : 'hover:bg-slate-800/40'}`}>
        <td className="py-2 px-1.5 sm:px-2.5 w-7 sm:w-9 align-middle">
          <input type="checkbox" aria-label={`Select wallet #${item.index}`} checked={isSelected} onChange={() => onToggleSelect(item.index)} className="rounded border-slate-700 bg-slate-900 text-sky-500 cursor-pointer" />
        </td>

        <td className="py-2 px-1 sm:px-2 w-10 sm:w-14 text-slate-400 font-mono tabular-nums text-[11px] sm:text-xs whitespace-nowrap truncate align-middle">
          <span>#{item.index}</span>{isMatched && <span className="ml-1 text-[9px] font-bold text-emerald-300">★</span>}
        </td>

        <td className="py-2 px-1.5 sm:px-2.5 font-mono text-[11px] sm:text-xs text-sky-400 align-middle">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-sans font-semibold rounded border border-slate-700 bg-slate-900 text-slate-200 shrink-0">
              <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
              <span>{chainBadgeLabel}</span>
            </span>
            <span className="truncate" title={item.address}>
              <span className="sm:hidden">{item.address.slice(0, 6)}…{item.address.slice(-4)}</span>
              <span className="hidden sm:inline lg:hidden">{item.address.slice(0, 10)}…{item.address.slice(-6)}</span>
              <span className="hidden lg:inline">{item.address}</span>
            </span>
            <button type="button" onClick={handleCopyAddrClick} aria-label={`Copy address ${item.address}`} title="Copy address" className="p-1 text-slate-400 hover:text-slate-100 rounded hover:bg-slate-800 shrink-0 cursor-pointer">
              {addrCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            </button>
            {item.syncStatus === 'Saved' ? (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-emerald-500/40 bg-emerald-950/60 text-[10px] font-sans font-semibold text-emerald-300 shrink-0">
                <CheckCircle2 className="w-2.5 h-2.5 text-emerald-400 shrink-0" /><span>Saved</span>
              </span>
            ) : item.syncStatus === 'Pending' ? (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-sky-500/40 bg-sky-950/60 text-[10px] font-sans font-semibold text-sky-300 shrink-0">
                <RefreshCw className="w-2.5 h-2.5 text-sky-400 animate-spin shrink-0" /><span>Pending</span>
              </span>
            ) : item.syncStatus === 'Local only' ? (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-950/60 text-[10px] font-sans font-semibold text-amber-300 shrink-0">
                <span>Local only</span>
              </span>
            ) : isSaved ? (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-emerald-500/40 bg-emerald-950/60 text-[10px] font-sans font-semibold text-emerald-300 shrink-0">
                <CheckCircle2 className="w-2.5 h-2.5 text-emerald-400 shrink-0" /><span>Saved</span>
                <Link href="/wallets" className="underline text-sky-300 hover:text-sky-200 ml-0.5">Wallets</Link>
              </span>
            ) : null}
          </div>
        </td>

        {showBalance && (
          <td className="py-2 px-1.5 sm:px-2.5 font-mono text-[11px] sm:text-xs tabular-nums align-middle">
            <div className="flex items-center justify-between gap-1.5 min-w-0">
              <div title={balDisplay.tooltip} className="inline-flex items-center gap-1.5 min-w-0 cursor-help truncate">
                <span className={`w-2 h-2 rounded-full shrink-0 ${balDisplay.dotClass}`} />
                <span className={`truncate ${isFunded ? 'text-emerald-300 font-semibold' : activeBalance?.isStale ? 'text-amber-200' : 'text-slate-200'}`}>{balDisplay.nativeText}</span>
              </div>
              <div className="inline-flex items-center gap-1 shrink-0">
                {isEvm && (
                  <select
                    aria-label={`Select chain to check for wallet #${item.index}`}
                    value={rowChain}
                    onChange={(e) => setRowChain(e.target.value)}
                    className="h-6 max-w-[82px] rounded border border-slate-700 bg-slate-950 px-1 text-[10px] font-mono text-slate-200 focus:border-sky-500 focus:outline-none cursor-pointer"
                  >
                    {evmChains.map((c) => (
                      <option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>
                    ))}
                  </select>
                )}
                <button type="button" disabled={isChecking || isGeneratorRunning || hourlyRemaining <= 0} onClick={() => onCheckRow(item, activeChainKey)} title={balDisplay.tooltip} className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-sans font-medium text-slate-200 bg-slate-950 border border-slate-700 rounded hover:bg-slate-800 disabled:opacity-40 shrink-0 cursor-pointer">
                  <RefreshCw className={`w-2.5 h-2.5 text-sky-400 ${isChecking ? 'animate-spin' : ''}`} /><span>Check</span>
                </button>
              </div>
            </div>
          </td>
        )}

        <td className="py-2 px-1.5 sm:px-2.5 font-mono text-[11px] sm:text-xs whitespace-nowrap truncate align-middle">
          <div className="inline-flex items-center gap-1.5 min-w-0">
            <span className={`px-1.5 py-0.5 text-[10px] font-sans font-semibold rounded border shrink-0 ${isRawKey ? 'border-violet-500/40 bg-violet-950/60 text-violet-300' : 'border-sky-500/40 bg-sky-950/60 text-sky-300'}`}>
              {secretBadgeLabel}
            </span>
            {isRevealed ? <span className="text-amber-300 font-semibold select-none truncate">Revealed below</span> : <span className="text-slate-500 select-none truncate">{isRawKey ? (isBitcoin ? 'K/L•••• ••••' : '•••• ••••') : '•••• •••• ••••'}</span>}
          </div>
        </td>

        <td className="py-2 px-1.5 sm:px-2.5 w-9 sm:w-12 text-right whitespace-nowrap align-middle">
          <div className="inline-flex items-center justify-end relative" ref={menuRef}>
            <button type="button" aria-label={`Actions for wallet #${item.index}`} onClick={() => setMenuOpen((p) => !p)} className="p-1 text-slate-300 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer">
              <MoreHorizontal className="w-3.5 h-3.5" />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-7 z-30 w-48 rounded-md border border-slate-700 bg-slate-950 py-1 shadow-xl text-left font-sans text-xs">
                {isEvm && (
                  <button type="button" onClick={() => { setMenuOpen(false); onCheckAllChains(item) }} className="w-full px-3 py-1.5 flex items-center gap-2 text-emerald-300 hover:bg-slate-900 cursor-pointer font-medium">
                    <Layers className="w-3.5 h-3.5 text-emerald-400" /><span>Check all chains</span>
                  </button>
                )}
                <button type="button" onClick={() => { onToggleReveal(item.index); setMenuOpen(false) }} className="w-full px-3 py-1.5 flex items-center gap-2 text-amber-300 hover:bg-slate-900 cursor-pointer">
                  {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}<span>{isRevealed ? 'Hide' : `Reveal ${secretBadgeLabel}`}</span>
                </button>
                <button type="button" onClick={() => { onCopySeed(item); setMenuOpen(false) }} className="w-full px-3 py-1.5 flex items-center gap-2 text-slate-200 hover:bg-slate-900 cursor-pointer">
                  <Copy className="w-3.5 h-3.5 text-slate-400" /><span>Copy {secretBadgeLabel.toLowerCase()}</span>
                </button>
                {isSaved ? (
                  <Link href="/wallets" onClick={() => setMenuOpen(false)} className="w-full px-3 py-1.5 flex items-center gap-2 text-emerald-300 hover:bg-slate-900">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /><span>Saved (View Wallets)</span>
                  </Link>
                ) : (
                  <button type="button" onClick={() => { onSaveRow(item); setMenuOpen(false) }} className="w-full px-3 py-1.5 flex items-center gap-2 text-sky-300 hover:bg-slate-900 cursor-pointer">
                    <PlusCircle className="w-3.5 h-3.5 text-sky-400" /><span>Save</span>
                  </button>
                )}
                <button type="button" onClick={() => { setMenuOpen(false); onDeleteRow(item.index) }} className="w-full px-3 py-1.5 flex items-center gap-2 text-rose-300 hover:bg-rose-950/40 border-t border-slate-800/80 cursor-pointer">
                  <Trash2 className="w-3.5 h-3.5" /><span>Delete</span>
                </button>
              </div>
            )}
          </div>
        </td>
      </tr>
      {isRevealed && <RowSecretRevealPanel colSpan={showBalance ? 6 : 5} secret={item.phrase} label={`Revealed ${secretBadgeLabel} · Wallet #${item.index} (In-Memory Only)`} onClose={onHideReveal} />}
    </>
  )
})
