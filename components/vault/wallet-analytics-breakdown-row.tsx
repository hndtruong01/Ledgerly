// components/vault/wallet-analytics-breakdown-row.tsx — Table row for per-wallet breakdown with sortable Balance, full char counts, and category expansion
'use client'

import React, { useMemo } from 'react'
import { Check, CheckSquare, ChevronDown, ChevronUp, Copy, SearchCode, Sparkles, Square } from 'lucide-react'
import { Eip8117Address } from '@/components/ui/eip8117-address'
import type { RowBalanceState } from '@/components/vault/wallet-balance-types'
import { computeFullWalletCategoryAudit } from '@/lib/wallet-analytics-distinctive'
import type { HighlightSpan, TokenCohortStat, TraitKind, WalletAddressProfile } from '@/lib/wallet-analytics'

const VISIBLE_TRAITS = 2
const VISIBLE_UNIQUE = 3

export const computeHighlightMask = (
  profile: WalletAddressProfile,
  activeTokenStat: TokenCohortStat | null,
  activeTraitKind: TraitKind | null,
  activePositionalSlot: { pos: number; char: string } | null
): boolean[] => {
  const len = profile.rawBody.length, mask = new Array<boolean>(len).fill(false)
  const spans: HighlightSpan[] = []
  if (activePositionalSlot && profile.normalizedBody[activePositionalSlot.pos] === activePositionalSlot.char) spans.push({ start: activePositionalSlot.pos, end: activePositionalSlot.pos + 1 })
  if (activeTokenStat) spans.push(...(activeTokenStat.spansByWalletId[profile.id] ?? []))
  if (activeTraitKind) {
    for (const t of profile.traits) if (t.kind === activeTraitKind && t.endIndex > t.startIndex) spans.push({ start: t.startIndex, end: t.endIndex })
  }
  if (!activePositionalSlot && !activeTokenStat && !activeTraitKind) {
    for (const t of profile.traits.slice(0, 2)) if (t.endIndex > t.startIndex) spans.push({ start: t.startIndex, end: t.endIndex })
  }
  for (const sp of spans) {
    for (let i = Math.max(0, sp.start); i < Math.min(len, sp.end); i += 1) mask[i] = true
  }
  return mask
}

export interface WalletAnalyticsBreakdownRowProps {
  profile: WalletAddressProfile
  balanceState?: RowBalanceState
  isChecked: boolean
  isLookupActive: boolean
  lookupState: { profileId: string; start: number; length: number } | null
  dragRowState: { profileId: string; anchor: number } | null
  eip8117Enabled: boolean
  copiedId: string | null
  isRowExpanded: boolean
  activeTokenStat: TokenCohortStat | null
  activeTraitKind: TraitKind | null
  activePositionalSlot: { pos: number; char: string } | null
  onToggleSelectId: (id: string) => void
  onSelectWallet?: (profile: WalletAddressProfile) => void
  onSetCopiedId: (id: string | null) => void
  onSetLookupState: (state: { profileId: string; start: number; length: number } | null) => void
  onSetDragRowState: (state: { profileId: string; anchor: number } | null) => void
  onToggleRowTraits: (id: string) => void
  onQuickUse: (address: string, label: string) => void
}

export const WalletAnalyticsBreakdownRow = ({
  profile: p, balanceState, isChecked, isLookupActive, lookupState, dragRowState,
  eip8117Enabled, copiedId, isRowExpanded, activeTokenStat, activeTraitKind,
  activePositionalSlot, onToggleSelectId, onSelectWallet, onSetCopiedId,
  onSetLookupState, onSetDragRowState, onToggleRowTraits, onQuickUse,
}: WalletAnalyticsBreakdownRowProps): React.ReactElement => {
  const mask = computeHighlightMask(p, activeTokenStat, activeTraitKind, activePositionalSlot)
  const visibleTraits = isRowExpanded ? p.traits : p.traits.slice(0, VISIBLE_TRAITS)
  const hiddenTraitCount = Math.max(0, p.traits.length - VISIBLE_TRAITS)
  const visibleUnique = isRowExpanded ? p.uniqueOneOfOneTokens : p.uniqueOneOfOneTokens.slice(0, VISIBLE_UNIQUE)
  const hiddenUniqueCount = Math.max(0, p.uniqueOneOfOneTokens.length - VISIBLE_UNIQUE)
  const categoryAudit = useMemo(() => (isRowExpanded ? computeFullWalletCategoryAudit(p).filter((cat) => cat.detected) : []), [isRowExpanded, p])

  const balDisp = useMemo(() => {
    const sym = p.chainFamily === 'btc' ? 'BTC' : p.chainFamily === 'tron' ? 'TRX' : p.chainFamily === 'solana' ? 'SOL' : p.chain === 'polygon' ? 'POL' : p.chain === 'binance' || p.chain === 'bsc' ? 'BNB' : p.chain === 'avalanche' ? 'AVAX' : 'ETH'
    if (balanceState) {
      const isError = balanceState.status === 'Rate limited' || balanceState.status === 'Offline'
      const ethNum = parseFloat(balanceState.eth || '0')
      const funded = ethNum > 0
      const dot = isError ? 'bg-rose-500' : balanceState.isStale ? 'bg-amber-400' : funded ? 'bg-emerald-400' : balanceState.eth !== null ? 'bg-slate-400' : 'bg-slate-600'
      const text = funded ? `${balanceState.eth} ${sym}` : balanceState.eth !== null ? `0.00 ${sym}` : balanceState.status
      return { dot, text, isStale: Boolean(balanceState.isStale), sym }
    }
    if (p.balance) {
      const ethStr = typeof p.balance.eth === 'string' ? p.balance.eth : p.balance.eth?.formatted
      const symFromSnap = p.balance.symbol || sym, ethNum = parseFloat(ethStr || '0')
      const isErr = p.balance.status === 'error' || p.balance.status === 'rate_limited'
      return { dot: isErr ? 'bg-rose-500' : ethNum > 0 ? 'bg-amber-400' : 'bg-slate-400', text: ethStr ? `${ethStr} ${symFromSnap}` : 'Not checked', isStale: true, sym: symFromSnap }
    }
    return { dot: 'bg-slate-600', text: `Not checked (${sym})`, isStale: false, sym }
  }, [balanceState, p.balance, p.chain, p.chainFamily])

  return (
    <>
      <tr onClick={() => onSelectWallet?.(p)} className={`hover:bg-slate-800/40 cursor-pointer ${isChecked ? 'bg-sky-950/20' : ''}`}>
        <td className="py-2.5 px-2.5 align-top" onClick={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => onToggleSelectId(p.id)} className="text-slate-400 hover:text-sky-400 cursor-pointer">
            {isChecked ? <CheckSquare className="w-4 h-4 text-sky-400" /> : <Square className="w-4 h-4" />}
          </button>
        </td>
        <td className="py-2.5 px-2 align-top break-words">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-100 hover:text-sky-300 break-words leading-snug">{p.label}</span>
            <button type="button" onClick={(e) => { e.stopPropagation(); onToggleRowTraits(p.id) }} title={isRowExpanded ? 'Collapse categories' : 'Expand full category audit'} className="text-slate-400 hover:text-sky-300 p-0.5">
              {isRowExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
          <div className="text-[10px] font-mono text-slate-400 break-words">{p.source === 'vault' ? 'Vault' : 'Watch'} · {p.chain}{p.batchTag ? ` · ${p.batchTag}` : ''}</div>
        </td>
        <td className="py-2.5 px-2 font-mono text-[11px] align-top" onClick={(e) => e.stopPropagation()}>
          <div className="inline-flex items-center gap-1 bg-slate-950/90 px-2 py-1 rounded border border-slate-800 max-w-full select-none">
            {eip8117Enabled && p.leadingZeroNibbles >= 4 ? (
              <Eip8117Address address={p.address} className="text-slate-200" />
            ) : (
              <>
                <span className="text-slate-500 shrink-0">{p.prefix}</span>
                <span className="tracking-tight whitespace-nowrap">
                  {p.rawBody.split('').map((ch, idx) => {
                    const inLookupRange = isLookupActive && lookupState && idx >= lookupState.start && idx < lookupState.start + lookupState.length
                    return (
                      <span key={idx} onMouseDown={() => { onSetDragRowState({ profileId: p.id, anchor: idx }); onSetLookupState({ profileId: p.id, start: idx, length: 1 }) }}
                        onMouseEnter={() => { if (!dragRowState || dragRowState.profileId !== p.id) return; const s = Math.min(dragRowState.anchor, idx), e = Math.max(dragRowState.anchor, idx); onSetLookupState({ profileId: p.id, start: s, length: e - s + 1 }) }}
                        className={inLookupRange ? 'bg-amber-400 text-slate-950 font-bold rounded-[2px]' : mask[idx] ? 'bg-sky-400 text-slate-950 font-bold rounded-[2px]' : ch >= '0' && ch <= '9' ? 'text-slate-200 hover:bg-slate-800' : 'text-slate-400 hover:bg-slate-800'}>
                        {ch}
                      </span>
                    )
                  })}
                </span>
              </>
            )}
            <button type="button" onClick={() => onSetLookupState({ profileId: p.id, start: 0, length: Math.min(4, p.rawBody.length) })} title="Inspect substring uniqueness" className={`ml-0.5 shrink-0 cursor-pointer ${isLookupActive ? 'text-amber-300' : 'text-slate-500 hover:text-sky-300'}`}><SearchCode className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => onQuickUse(p.address, p.label)} title="Quick Use → Vanity" className="text-slate-500 hover:text-amber-300 shrink-0 cursor-pointer"><Sparkles className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => { void navigator.clipboard.writeText(p.address); onSetCopiedId(p.id); window.setTimeout(() => onSetCopiedId(null), 1500) }} title="Copy address" className="text-slate-500 hover:text-slate-200 shrink-0 cursor-pointer">{copiedId === p.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}</button>
          </div>
        </td>
        <td className="py-2.5 px-2 font-mono text-[11px] tabular-nums align-top break-words">
          <div className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full shrink-0 ${balDisp.dot}`} />
            <span className="font-semibold text-slate-200 truncate">{balDisp.text}</span>
            {balDisp.isStale && <span className="px-1 py-0.2 text-[9px] font-mono uppercase rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">Stale</span>}
          </div>
        </td>
        <td className="py-2.5 px-2 align-top break-words">
          <div className="flex items-center gap-2 font-mono tabular-nums">
            <span className={`font-bold ${p.specialnessScore >= 40 ? 'text-amber-300' : p.specialnessScore >= 20 ? 'text-sky-300' : 'text-slate-300'}`}>{p.specialnessScore}/100</span>
            <div className="w-12 h-1.5 bg-slate-800 rounded-full overflow-hidden border border-slate-700/70"><div className={`h-full ${p.specialnessScore >= 40 ? 'bg-amber-400' : p.specialnessScore >= 20 ? 'bg-sky-400' : 'bg-slate-500'}`} style={{ width: `${Math.max(4, p.specialnessScore)}%` }} /></div>
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 font-sans whitespace-normal break-words leading-snug">{p.traitProbabilityReadout}</div>
        </td>
        <td className="py-2.5 px-2 align-top" onClick={(e) => e.stopPropagation()}>
          {p.uniqueOneOfOneTokens.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {visibleUnique.map((tok) => <span key={tok} className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-amber-950/50 text-amber-300 border border-amber-500/30">{tok}</span>)}
              {hiddenUniqueCount > 0 && <button type="button" onClick={() => onToggleRowTraits(p.id)} className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-slate-300 hover:text-white border border-slate-700 cursor-pointer">{isRowExpanded ? 'Less' : `+${hiddenUniqueCount}`}</button>}
            </div>
          ) : <span className="text-[11px] font-mono text-slate-500">—</span>}
        </td>
        <td className="py-2.5 px-2 align-top" onClick={(e) => e.stopPropagation()}>
          {p.traits.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {visibleTraits.map((t) => <span key={t.id} title={`${t.description} · ${t.probabilityReadout}`} className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-sky-950/50 text-sky-200 border border-sky-500/30 whitespace-normal break-words leading-snug">{t.label}</span>)}
              {hiddenTraitCount > 0 && <button type="button" onClick={() => onToggleRowTraits(p.id)} className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-sky-300 hover:text-sky-100 border border-slate-700 cursor-pointer">{isRowExpanded ? 'Less' : `+${hiddenTraitCount}`}</button>}
            </div>
          ) : <span className="text-[11px] text-slate-500">Standard random</span>}
        </td>
        <td className="py-2.5 px-2 font-mono text-[11px] tabular-nums align-top whitespace-normal break-words">
          <div><span className="text-sky-300">{Math.round(p.digitRatio * 100)}% num</span><span className="text-slate-500"> · </span><span className="text-amber-300">{Math.round((1 - p.digitRatio) * 100)}% hex</span></div>
          <div className="text-[10px] text-slate-500">{p.digitCount}d / {p.letterCount}a · top &apos;{p.mostFrequentChar.char.toUpperCase()}&apos;({p.mostFrequentChar.count}×)</div>
          <div className="text-[10px] font-mono text-slate-300 mt-1 flex flex-wrap gap-1 leading-tight" title="Per-character count breakdown">
            {p.charCounts.map((c) => (
              <span key={c.char} className="px-1 py-0.5 rounded bg-slate-950/90 border border-slate-800 text-[10px]"><strong className={c.char >= '0' && c.char <= '9' ? 'text-sky-300' : 'text-amber-300'}>{c.char}</strong>: {c.count}</span>
            ))}
          </div>
        </td>
        <td className="py-2.5 px-2 font-mono text-[11px] tabular-nums align-top whitespace-normal break-words">
          <div className="text-slate-200">{p.shannonEntropy.toFixed(2)} bits</div>
          <div className="text-[10px] text-slate-400">{p.leadingZeroNibbles} lead 0s · {p.calldataZeroBytes} zero-bytes</div>
        </td>
      </tr>
      {isRowExpanded && (
        <tr className="bg-slate-950/95 border-b border-slate-800">
          <td colSpan={9} className="p-3.5">
            <div className="rounded border border-slate-800 bg-slate-900/60 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-200">
                <span>Complete Category Audit for {p.label} (Exact Real Probabilities)</span>
                <button type="button" onClick={() => onQuickUse(p.address, p.label)} className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer">
                  <Sparkles className="w-3 h-3" /><span>Quick Use → Vanity</span>
                </button>
              </div>
              {categoryAudit.length === 0 ? (
                <p className="text-xs font-mono text-slate-400">No notable traits.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                  {categoryAudit.map((cat) => (
                    <div key={cat.id} className={`p-2 rounded border font-mono ${cat.accentClass}`}>
                      <div className="flex items-center justify-between font-semibold">
                        <span className="truncate">{cat.title}</span>
                        <span className="text-amber-300 text-[10px]">1 in {cat.probabilityOneIn.toLocaleString('en-US')}</span>
                      </div>
                      <div className="text-[11px] text-slate-300 mt-0.5">{cat.valueDisplay}</div>
                      <div className="text-[10px] text-slate-400 truncate mt-0.5">{cat.description}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  )
}
