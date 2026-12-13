// components/vault/vanity-result-card.tsx — Clean card layout for a discovered vanity address result with Check Balance loading state and balance readout
'use client'

import React, { useMemo, useState } from 'react'
import { Check, Copy, ExternalLink, Eye, EyeOff, Layers, Loader2, RefreshCw, Wallet } from 'lucide-react'
import { PortalAddressMenu, type PortalAddressMenuItem } from '@/components/ui/portal-address-menu'
import { ActivityTypeBadge } from '@/components/vault/activity-type-badge'
import { CompactAddressView } from '@/components/vault/compact-address-view'
import { CompactSecretView } from '@/components/vault/compact-secret-view'
import { classifyWalletBalance, hasPositiveBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
import type { VanityMatchEntry } from '@/components/vault/vanity-results-list'
import { getExplorerAddressUrl } from '@/lib/activity-rpc'
import { getChainRegistryEntry } from '@/lib/chains/registry'
import { buildWalletAddressProfile } from '@/lib/wallet-analytics'
import type { ChainConfig } from '@/types/wallet'

export interface VanityResultCardProps {
  item: VanityMatchEntry; defaultChain: string; evmChains: ChainConfig[]; selected: boolean; isRevealed: boolean
  balance?: RowBalanceState; chainBalancesMap?: Record<string, RowBalanceState>; isGeneratorRunning: boolean
  onToggleSelect: (id: string) => void; onToggleReveal: (id: string) => void; onHideReveal: () => void
  onCheckRow: (item: VanityMatchEntry, targetChain?: string) => void
  onCheckAllChains: (item: VanityMatchEntry) => void; onRetrySave?: (item: VanityMatchEntry) => void
}

export const VanityResultCard = ({
  item, defaultChain, evmChains, selected, isRevealed, balance, chainBalancesMap,
  isGeneratorRunning, onToggleSelect, onToggleReveal, onHideReveal, onCheckRow, onCheckAllChains, onRetrySave,
}: VanityResultCardProps): React.ReactElement => {
  const [copiedAddr, setCopiedAddr] = useState<boolean>(false)
  const [rowChain, setRowChain] = useState<string>(defaultChain)
  const [prevChain, setPrevChain] = useState<string>(defaultChain)

  if (defaultChain !== prevChain) {
    setPrevChain(defaultChain)
    setRowChain(defaultChain)
  }

  const profile = useMemo(() => buildWalletAddressProfile({
    id: item.id, label: item.matchedLabel ?? item.matchedPattern, address: item.address,
    chain: rowChain, chainFamily: 'evm', source: 'vault',
  }), [item.id, item.matchedLabel, item.matchedPattern, item.address, rowChain])

  const entry = getChainRegistryEntry(rowChain, evmChains)
  const activeBalance = chainBalancesMap?.[`${rowChain.toLowerCase()}:${item.address.toLowerCase()}`] ?? balance
  const isChecking = Boolean(activeBalance?.isRefreshing)
  const isFunded = hasPositiveBalance(activeBalance)
  const balInfo = classifyWalletBalance(activeBalance, 'evm', rowChain, evmChains)
  const checkDisabled = isGeneratorRunning || isChecking
  const displayBalance = balInfo.mainAmountText ?? balInfo.statusLabel

  const handleCopyAddress = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(item.address)
      setCopiedAddr(true)
      setTimeout(() => setCopiedAddr(false), 1500)
    } catch {
      setCopiedAddr(false)
    }
  }

  const menuItems: PortalAddressMenuItem[] = [
    { id: 'check-all', label: 'Check all chains', icon: <Layers className="w-3.5 h-3.5 text-emerald-400 shrink-0" />, tone: 'emerald', disabled: isGeneratorRunning, onSelect: () => onCheckAllChains(item) },
    { id: 'copy-addr', label: copiedAddr ? 'Copied address' : 'Copy address', icon: copiedAddr ? <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />, onSelect: () => void handleCopyAddress() },
    { id: 'reveal', label: isRevealed ? (item.secretType === 'seed' ? 'Hide Seed Phrase' : 'Hide Private Key') : (item.secretType === 'seed' ? 'Reveal Seed Phrase (15s)' : 'Reveal Private Key (15s)'), icon: isRevealed ? <EyeOff className="w-3.5 h-3.5 shrink-0" /> : <Eye className="w-3.5 h-3.5 shrink-0" />, tone: 'amber', onSelect: () => onToggleReveal(item.id) },
  ]

  const borderClass = isFunded
    ? 'border-emerald-500/50 bg-emerald-950/20'
    : selected ? 'border-sky-500/50 bg-sky-950/15' : 'border-slate-800 bg-slate-900/70'

  return (
    <article className={`rounded-lg border p-3.5 sm:p-4 transition-colors space-y-3 ${borderClass}`}>
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <input
            type="checkbox" checked={selected} onChange={() => onToggleSelect(item.id)}
            aria-label={`Select ${item.address}`} className="mt-1 rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer shrink-0"
          />
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <CompactAddressView address={item.address} highlightRanges={item.highlightRanges} />
              <button
                type="button" onClick={() => void handleCopyAddress()} title={copiedAddr ? 'Copied!' : 'Copy address'}
                aria-label={`Copy address ${item.address}`}
                className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-0.5 text-[11px] font-mono text-slate-300 hover:text-white bg-slate-950 border border-slate-800 rounded cursor-pointer"
              >
                {copiedAddr ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-slate-400" />}
                <span>{copiedAddr ? 'Copied' : 'Copy'}</span>
              </button>
              {item.syncStatus === 'Saved' && <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded bg-emerald-950/80 text-emerald-300 border border-emerald-500/40">Saved</span>}
              {item.syncStatus === 'Pending' && <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded bg-sky-950/80 text-sky-300 border border-sky-500/40">Saving…</span>}
              {(item.syncStatus === 'Not saved, retry' || item.syncStatus === 'Local only') && (
                <span className="inline-flex items-center gap-1">
                  <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded bg-rose-950/80 text-rose-300 border border-rose-500/40">Not saved, retry</span>
                  {onRetrySave && <button type="button" onClick={() => onRetrySave(item)} className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded bg-amber-500/20 text-amber-200 border border-amber-500/50 cursor-pointer">Retry</button>}
                </span>
              )}
              {item.syncStatus === 'Not saved' && <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded bg-slate-800/80 text-slate-300 border border-slate-700/60">{item.targetQualified === false ? `Held (${item.matchedRuleCount ?? 0}/${item.totalGroupRules ?? '?'})` : 'Not saved'}</span>}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
              <span className="px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/30 text-emerald-300">
                {item.targetGroupLabel ? `Target: ${item.targetGroupLabel} · ${item.matchedRuleCount ?? '?'}/${item.totalGroupRules ?? '?'} rules · ` : ''}
                {item.matchedLabels && item.matchedLabels.length > 0 ? `Matched: ${item.matchedLabels.join(' + ')}` : (item.matchedLabel ? `${item.matchedLabel} (${item.matchedPattern})` : item.matchedPattern)}
              </span>
              {(item.sourceAddress || item.patternKind) && (
                <span className="px-1.5 py-0.5 rounded bg-violet-950/70 border border-violet-500/40 text-violet-200">
                  {[item.sourceAddress ? `0x${item.sourceAddress.replace(/^0x/i, '').slice(0, 4)}…${item.sourceAddress.slice(-4)}` : null, item.patternKind].filter(Boolean).join(' · ')}
                </span>
              )}
              <span title={profile.traitProbabilityReadout} className="px-1.5 py-0.5 rounded bg-sky-950/80 border border-sky-500/40 text-sky-200 font-semibold">
                Score {profile.specialnessScore}/100
              </span>
              <ActivityTypeBadge chain={rowChain} address={item.address} compact />
              <span className="text-slate-400 tabular-nums">{item.attempts.toLocaleString()} tries · {(item.elapsedMs / 1000).toFixed(2)}s</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <CompactSecretView secret={item.secretType === 'seed' ? (item.seedPhrase ?? '') : (item.privateKey ?? '')} secretType={item.secretType ?? 'key'} isRevealed={isRevealed} onToggleReveal={() => onToggleReveal(item.id)} onHide={onHideReveal} />
          <PortalAddressMenu ariaLabel={`Actions for vanity match ${item.address}`} items={menuItems} menuWidth={204} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-800/80">
        <div title={balInfo.tooltip} className="flex flex-wrap items-center gap-2 min-w-0">
          <Wallet className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="text-xs text-slate-400">Wallet Balance:</span>
          {isChecking ? (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-sky-500/40 bg-sky-950/50 text-xs font-mono text-sky-200 tabular-nums">
              <Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin shrink-0" />
              <span>Checking {entry.symbol} balance…</span>
            </span>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5 font-mono tabular-nums">
              <span className={`w-2 h-2 rounded-full shrink-0 ${balInfo.dotColorClass}`} />
              <span className={`text-xs font-semibold ${isFunded ? 'text-emerald-300' : balInfo.checkState === 'not-checked' ? 'text-slate-400' : 'text-slate-100'}`}>{displayBalance}</span>
              {balInfo.checkState !== 'not-checked' && (
                <span className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${balInfo.checkState === 'fresh' ? 'bg-sky-950/70 text-sky-300 border-sky-500/40' : balInfo.checkState === 'stale' ? 'bg-amber-950/70 text-amber-300 border-amber-500/40' : 'bg-rose-950/70 text-rose-300 border-rose-500/40'}`}>{balInfo.checkLabel}</span>
              )}
              {balInfo.valueLabel && (
                <span className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${balInfo.valueClass === 'funded' ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40' : balInfo.valueClass === 'dust' ? 'bg-amber-950/70 text-amber-200 border-amber-500/40' : 'bg-slate-900 text-slate-300 border-slate-700'}`}>{balInfo.valueLabel}</span>
              )}
              {activeBalance?.syncFailed && <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-amber-950/80 text-amber-300 border border-amber-500/50">Not synced</span>}
              {balInfo.checkedTimeShort && <span className="text-[11px] text-slate-400">· Checked {balInfo.checkedTimeShort}{balInfo.activityState ? ` · ${balInfo.activityState}` : ''}{balInfo.activityDetail ? ` (${balInfo.activityDetail})` : ''}</span>}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          <select aria-label={`Select chain for ${item.address}`} value={rowChain} onChange={(e) => setRowChain(e.target.value)} className="min-h-[44px] sm:min-h-0 sm:h-8 rounded border border-slate-800 bg-slate-950 px-2 text-base sm:text-xs font-mono text-slate-200 focus:border-sky-500 focus:outline-none cursor-pointer">
            {evmChains.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>)}
          </select>
          <button type="button" disabled={checkDisabled} aria-busy={isChecking} onClick={() => onCheckRow(item, rowChain)} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 sm:h-8 px-3 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 disabled:cursor-not-allowed rounded-md cursor-pointer shrink-0 transition-colors">
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isChecking ? 'animate-spin' : ''}`} />
            <span>{isChecking ? 'Checking…' : 'Check Balance'}</span>
          </button>
        </div>
      </div>
    </article>
  )
}
