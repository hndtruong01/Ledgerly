// components/vault/wallet-analytics-breakdown-row.tsx — Compact single-line row renderer and expandable EIP-55 / calldata audit drawer for Per-Wallet Breakdown Table
'use client'

import React from 'react'
import { ChevronDown, ChevronRight, Copy, Check, Sparkles } from 'lucide-react'
import { Eip8117Address } from '@/components/ui/eip8117-address'
import { classifyWalletBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
import { getChainRegistryEntry } from '@/lib/chains/registry'
import type { HighlightSpan, TokenCohortStat, TraitKind, WalletAddressProfile } from '@/lib/wallet-analytics'
import type { ChainFamily } from '@/types/wallet'

export interface WalletAnalyticsBreakdownRowProps {
  profile: WalletAddressProfile
  balanceState?: RowBalanceState
  isChecked: boolean
  isLookupActive?: boolean
  lookupState?: { profileId: string; start: number; length: number } | null
  dragRowState?: { profileId: string; anchor: number } | null
  eip8117Enabled?: boolean
  copiedId?: string | null
  isRowExpanded?: boolean
  activeTokenStat?: TokenCohortStat | null
  activeTraitKind?: TraitKind | null
  activePositionalSlot?: { pos: number; char: string } | null
  onToggleSelectId: (id: string) => void
  onSelectWallet?: (profile: WalletAddressProfile) => void
  onSetCopiedId?: (id: string | null) => void
  onSetLookupState?: (st: { profileId: string; start: number; length: number } | null) => void
  onSetDragRowState?: (st: { profileId: string; anchor: number } | null) => void
  onToggleRowTraits?: (id: string) => void
  onQuickUse?: (address: string, label: string, chain?: string) => void
}

const toChainFamily = (f: string): ChainFamily => {
  if (f === 'bitcoin' || f === 'solana' || f === 'tron' || f === 'ed25519') return f
  return 'evm'
}

export const WalletAnalyticsBreakdownRow = ({
  profile: p, balanceState, isChecked, isLookupActive, copiedId, isRowExpanded,
  activeTraitKind, onToggleSelectId, onSelectWallet, onSetCopiedId, onToggleRowTraits, onQuickUse,
}: WalletAnalyticsBreakdownRowProps): React.ReactElement => {
  const chainEntry = getChainRegistryEntry(p.chain)
  const family = toChainFamily(p.chainFamily)
  const balInfo = classifyWalletBalance(balanceState, family, p.chain)
  const charSummaryTitle = p.charCounts.map((cc) => `${cc.char.toUpperCase()}:${cc.count}`).join(' ')
  const topChars = [...p.charCounts].sort((a, b) => b.count - a.count).slice(0, 3)

  return (
    <React.Fragment>
      <tr className={`transition-colors ${isChecked ? 'bg-sky-950/25' : 'hover:bg-slate-800/35'}`}>
        <td className="py-2 px-2.5 align-middle whitespace-nowrap">
          <input
            type="checkbox" checked={isChecked} onChange={() => onToggleSelectId(p.id)}
            aria-label={`Select ${p.label}`} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer"
          />
        </td>
        <td className="py-2 px-2 align-middle whitespace-nowrap">
          <div className="flex items-center gap-1.5 max-w-[128px]">
            <button
              type="button" onClick={() => onSelectWallet?.(p)} title={p.label}
              className="text-xs font-medium text-slate-100 hover:text-sky-300 hover:underline text-left truncate cursor-pointer"
            >
              {p.label}
            </button>
            <span className="px-1 py-0.2 text-[10px] font-mono rounded border border-slate-800 bg-slate-950 text-slate-300 shrink-0">
              {chainEntry.symbol}
            </span>
          </div>
        </td>
        <td className="py-2 px-2 align-middle font-mono text-xs text-slate-200 whitespace-nowrap">
          <div className="flex items-center gap-1.5">
            <Eip8117Address address={p.address} />
            <button
              type="button" title="Copy address"
              onClick={async () => {
                await navigator.clipboard.writeText(p.address)
                onSetCopiedId?.(p.id)
                setTimeout(() => onSetCopiedId?.(null), 1500)
              }}
              className="p-1 rounded text-slate-500 hover:text-slate-200 cursor-pointer"
            >
              {copiedId === p.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            </button>
            {onQuickUse && (
              <button
                type="button" title="Quick Use in Vanity search"
                onClick={() => onQuickUse(p.address, p.label, p.chain)}
                className="p-1 rounded text-amber-400/80 hover:text-amber-300 cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
              </button>
            )}
          </div>
        </td>
        <td className="py-2 px-2 align-middle font-mono text-xs whitespace-nowrap">
          <div className="inline-flex items-center gap-1.5" title={balInfo.tooltip}>
            <span className={`w-2 h-2 rounded-full shrink-0 ${balInfo.dotColorClass}`} />
            <span className={balInfo.filterCategory === 'funded' ? 'text-emerald-300 font-semibold' : 'text-slate-400'}>
              {balInfo.statusLabel}
            </span>
          </div>
        </td>
        <td className="py-2 px-2 align-middle font-mono text-xs whitespace-nowrap">
          <div className="inline-flex items-center gap-1.5">
            <span className={`px-1.5 py-0.5 rounded font-bold ${p.specialnessScore >= 40 ? 'bg-amber-400 text-slate-950' : p.specialnessScore >= 18 ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40' : 'bg-slate-800 text-slate-400'}`}>
              {p.specialnessScore}
            </span>
            <span className="text-[11px] text-slate-400">{p.traitProbabilityReadout}</span>
          </div>
        </td>
        <td className="py-2 px-2 align-middle font-mono text-xs whitespace-nowrap">
          {p.uniqueOneOfOneTokens.length === 0 ? (
            <span className="text-[11px] text-slate-500">—</span>
          ) : (
            <div className="inline-flex items-center gap-1">
              {p.uniqueOneOfOneTokens.slice(0, 2).map((tok) => (
                <span key={tok} className="px-1.5 py-0.5 text-[10px] rounded bg-emerald-950/60 text-emerald-300 border border-emerald-500/30">
                  {tok}
                </span>
              ))}
              {p.uniqueOneOfOneTokens.length > 2 && <span className="text-[10px] text-slate-500">+{p.uniqueOneOfOneTokens.length - 2}</span>}
            </div>
          )}
        </td>
        <td className="py-2 px-2 align-middle whitespace-nowrap">
          {p.traits.length === 0 ? (
            <span className="text-[11px] text-slate-500">—</span>
          ) : (
            <div className="inline-flex items-center gap-1">
              {p.traits.slice(0, 2).map((t, idx) => (
                <span key={`${t.kind}-${idx}`} className={`px-1.5 py-0.5 text-[10px] font-mono rounded border ${activeTraitKind === t.kind ? 'bg-amber-400 text-slate-950 border-amber-400 font-bold' : 'bg-slate-950 text-amber-300 border-amber-500/30'}`}>
                  {t.label}
                </span>
              ))}
              {p.traits.length > 2 && <span className="text-[10px] font-mono text-slate-500">+{p.traits.length - 2}</span>}
            </div>
          )}
        </td>
        <td className="py-2 px-2 align-middle font-mono text-[11px] whitespace-nowrap" title={charSummaryTitle}>
          <div className="inline-flex items-center gap-1">
            {topChars.map((cc) => (
              <span key={cc.char} className={`px-1.5 py-0.5 rounded border ${cc.count >= 5 ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 font-semibold' : 'bg-slate-950 text-slate-400 border-slate-800'}`}>
                {cc.char.toUpperCase()}:{cc.count}
              </span>
            ))}
            {p.charCounts.length > 3 && <span className="text-[10px] text-slate-500">+{p.charCounts.length - 3}</span>}
          </div>
        </td>
        <td className="py-2 px-2 align-middle font-mono text-xs whitespace-nowrap">
          <div className="inline-flex items-center justify-between gap-1.5 w-full">
            <span className="text-slate-300">H={p.shannonEntropy.toFixed(2)}</span>
            <span className="text-[11px] text-slate-400">0×{p.leadingZeroNibbles}</span>
            <button
              type="button" title="Toggle traits breakdown"
              onClick={() => onToggleRowTraits?.(p.id)}
              className="p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              {isRowExpanded ? <ChevronDown className="w-3.5 h-3.5 text-sky-400" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          </div>
        </td>
      </tr>
      {isRowExpanded && (
        <tr className="bg-slate-950/90 border-b border-slate-800">
          <td colSpan={9} className="p-3 text-xs font-mono space-y-1.5">
            <div className="flex flex-wrap items-center gap-4 text-slate-300 text-[11px]">
              <span>Digits: <strong className="text-sky-300">{p.digitCount}</strong> ({Math.round(p.digitRatio * 100)}%)</span>
              <span>Letters: <strong className="text-amber-300">{p.letterCount}</strong></span>
              <span>Case: {p.uppercaseCount} upper / {p.lowercaseCount} lower</span>
              <span>Distinct: {p.distinctCharCount}/16</span>
              <span>Calldata zeros: {p.calldataZeroBytes}B</span>
            </div>
            <div className="text-[11px] text-slate-400">All character counts: {charSummaryTitle}</div>
          </td>
        </tr>
      )}
    </React.Fragment>
  )
}
