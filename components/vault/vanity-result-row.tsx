// components/vault/vanity-result-row.tsx — Fixed-height two-line row for Vanity Discovered Matches with merged Balance + chain tracker cell and sticky right actions
'use client'

import React, { useMemo, useState } from 'react'
import { Check, Copy, ExternalLink, Eye, EyeOff, Layers, RefreshCw } from 'lucide-react'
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

export interface VanityResultRowProps {
  item: VanityMatchEntry
  defaultChain: string
  evmChains: ChainConfig[]
  selected: boolean
  isRevealed: boolean
  balance?: RowBalanceState
  chainBalancesMap?: Record<string, RowBalanceState>
  isGeneratorRunning: boolean
  remainingChecks: number
  onToggleSelect: (id: string) => void
  onToggleReveal: (id: string) => void
  onHideReveal: () => void
  onCheckRow: (item: VanityMatchEntry, targetChain?: string) => void
  onCheckAllChains: (item: VanityMatchEntry) => void
  onRetrySave?: (item: VanityMatchEntry) => void
}

export const VanityResultTableRow = ({
  item,
  defaultChain,
  evmChains,
  selected,
  isRevealed,
  balance,
  chainBalancesMap,
  isGeneratorRunning,
  remainingChecks,
  onToggleSelect,
  onToggleReveal,
  onHideReveal,
  onCheckRow,
  onCheckAllChains,
  onRetrySave,
}: VanityResultRowProps): React.ReactElement => {
  const [copiedAddr, setCopiedAddr] = useState<boolean>(false)
  const [rowChain, setRowChain] = useState<string>(defaultChain)
  const [prevChain, setPrevChain] = useState<string>(defaultChain)

  if (defaultChain !== prevChain) {
    setPrevChain(defaultChain)
    setRowChain(defaultChain)
  }

  const profile = useMemo(
    () => buildWalletAddressProfile({ id: item.id, label: item.matchedLabel ?? item.matchedPattern, address: item.address, chain: rowChain, chainFamily: 'evm', source: 'vault' }),
    [item.id, item.matchedLabel, item.matchedPattern, item.address, rowChain]
  )

  const entry = getChainRegistryEntry(rowChain, evmChains)
  const activeBalance = chainBalancesMap?.[`${rowChain.toLowerCase()}:${item.address.toLowerCase()}`] ?? balance
  const isChecking = Boolean(activeBalance?.isRefreshing), isFunded = hasPositiveBalance(activeBalance)
  const balInfo = classifyWalletBalance(activeBalance, 'evm', rowChain, evmChains)

  const handleCopyAddress = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(item.address)
      setCopiedAddr(true)
      setTimeout(() => setCopiedAddr(false), 1500)
    } catch {
      setCopiedAddr(false)
    }
  }

  const checkDisabled = isGeneratorRunning || isChecking
  const checkTooltip = isGeneratorRunning
    ? 'Disabled: Stop the generator before checking balance'
    : isChecking
      ? 'Checking balance…'
      : `Check ${entry.name} (${entry.symbol}) balance`

  const menuItems: PortalAddressMenuItem[] = [
    { id: 'check-all', label: 'Check all chains', icon: <Layers className="w-3.5 h-3.5 text-emerald-400 shrink-0" />, tone: 'emerald', disabled: isGeneratorRunning, onSelect: () => onCheckAllChains(item) },
    { id: 'copy-addr', label: copiedAddr ? 'Copied address' : 'Copy address', icon: copiedAddr ? <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />, onSelect: () => void handleCopyAddress() },
    { id: 'explorer', label: `Open in ${entry.name} Explorer`, icon: <ExternalLink className="w-3.5 h-3.5 text-sky-400 shrink-0" />, tone: 'sky', href: getExplorerAddressUrl(rowChain, item.address) },
    { id: 'reveal', label: isRevealed ? (item.secretType === 'seed' ? 'Hide Seed Phrase' : 'Hide Private Key') : (item.secretType === 'seed' ? 'Reveal Seed Phrase (15s)' : 'Reveal Private Key (15s)'), icon: isRevealed ? <EyeOff className="w-3.5 h-3.5 shrink-0" /> : <Eye className="w-3.5 h-3.5 shrink-0" />, tone: 'amber', onSelect: () => onToggleReveal(item.id) },
  ]

  const rowBgClass = isFunded
    ? 'bg-emerald-950/30 hover:bg-emerald-950/45'
    : selected
      ? 'bg-sky-950/25 hover:bg-slate-900/80'
      : 'bg-slate-950 hover:bg-slate-900/80'

  const stickyCellBgClass = isFunded
    ? 'bg-emerald-950 group-hover:bg-emerald-950'
    : selected
      ? 'bg-slate-900 group-hover:bg-slate-900'
      : 'bg-slate-950 group-hover:bg-slate-900'

  return (
    <tr className={`group h-14 max-h-14 transition-colors ${rowBgClass}`}>
      <td className="h-14 py-1.5 px-2.5 sm:px-3 w-9 align-middle">
        <input
          type="checkbox"
          checked={selected}
          onChange={() => onToggleSelect(item.id)}
          aria-label={`Select ${item.address}`}
          className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer"
        />
      </td>

      {/* Two-line Address + Trait/Score/Type cell */}
      <td className="h-14 py-1.5 px-2.5 sm:px-3 align-middle min-w-[230px]">
        <div className="flex flex-col justify-center gap-0.5 h-11 min-w-0 overflow-hidden">
          {/* Line 1: Address with inline copy button & sync badge */}
          <div className="flex items-center gap-1.5 min-w-0 leading-5">
            <CompactAddressView address={item.address} highlightRanges={item.highlightRanges} />
            <button
              type="button"
              onClick={() => void handleCopyAddress()}
              title={copiedAddr ? 'Copied!' : 'Copy address'}
              aria-label={`Copy address ${item.address}`}
              className="inline-flex items-center justify-center p-0.5 text-slate-400 hover:text-slate-100 rounded cursor-pointer shrink-0"
            >
              {copiedAddr ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            </button>
            {item.syncStatus === 'Saved' && <span className="px-1.5 py-0.2 text-[9px] font-mono font-semibold rounded bg-emerald-950/80 text-emerald-300 border border-emerald-500/40 shrink-0">Saved</span>}
            {item.syncStatus === 'Pending' && <span className="px-1.5 py-0.2 text-[9px] font-mono font-semibold rounded bg-sky-950/80 text-sky-300 border border-sky-500/40 shrink-0">Saving…</span>}
            {(item.syncStatus === 'Not saved, retry' || item.syncStatus === 'Local only') && (
              <span className="inline-flex items-center gap-1 shrink-0">
                <span title="Warning: Closing this tab loses this unsaved key" className="px-1.5 py-0.2 text-[9px] font-mono font-semibold rounded bg-rose-950/80 text-rose-300 border border-rose-500/40">Not saved, retry · Closing tab loses key</span>
                {onRetrySave && <button type="button" onClick={() => onRetrySave(item)} className="px-1.5 py-0.2 text-[9px] font-mono font-semibold rounded bg-amber-500/20 text-amber-200 border border-amber-500/50 hover:bg-amber-500/30 cursor-pointer">Retry</button>}
              </span>
            )}
            {item.syncStatus === 'Not saved' && <span className="px-1.5 py-0.2 text-[9px] font-mono font-semibold rounded bg-slate-800/80 text-slate-300 border border-slate-700/60 shrink-0">{item.targetQualified === false ? `Held (${item.matchedRuleCount ?? 0}/${item.totalGroupRules ?? '?'})` : 'Not saved'}</span>}
          </div>

          <div className="flex items-center gap-1.5 min-w-0 leading-4 overflow-hidden whitespace-nowrap">
            <span className="px-1.5 py-0.2 rounded bg-emerald-950/60 border border-emerald-500/30 text-[10px] font-mono text-emerald-300 truncate max-w-[260px]" title={(item.matchedLabels?.length ? item.matchedLabels.join(' + ') : item.matchedPattern)}>
              {item.targetGroupLabel ? `${item.targetGroupLabel} · ${item.matchedRuleCount ?? '?'}/${item.totalGroupRules ?? '?'} · ` : ''}
              {item.matchedLabels && item.matchedLabels.length > 0 ? item.matchedLabels.join(' + ') : (item.matchedLabel ? `${item.matchedLabel} (${item.matchedPattern})` : item.matchedPattern)}
            </span>
            {(item.sourceAddress || item.patternKind) && (
              <span className="px-1.5 py-0.2 rounded bg-violet-950/70 border border-violet-500/40 text-[10px] font-mono text-violet-200 shrink-0">
                {[item.sourceAddress ? `0x${item.sourceAddress.replace(/^0x/i, '').slice(0, 4)}…${item.sourceAddress.slice(-4)}` : null, item.patternKind].filter(Boolean).join(' · ')}
              </span>
            )}
            <span title={profile.traitProbabilityReadout} className="px-1.5 py-0.2 rounded bg-sky-950/80 border border-sky-500/40 text-[10px] font-mono font-semibold text-sky-200 shrink-0">Score {profile.specialnessScore}/100</span>
            <ActivityTypeBadge chain={rowChain} address={item.address} compact />
          </div>
        </div>
      </td>

      {/* Merged Balance + Chain tracker column */}
      <td className="h-14 py-1 px-2.5 whitespace-nowrap align-middle">
        <div
          title={balInfo.tooltip}
          className="inline-flex flex-col justify-center gap-0.5 px-2 py-1 rounded border border-slate-800/90 bg-slate-950/90 max-w-full"
        >
          <div className="inline-flex items-center gap-1.5 min-w-0">
            {isChecking ? (
              <>
                <RefreshCw className="w-3 h-3 text-sky-400 animate-spin shrink-0" />
                <span className="font-mono text-[11px] text-sky-200 tabular-nums">Checking {entry.symbol}…</span>
              </>
            ) : (
              <>
                <span className={`w-2 h-2 rounded-full shrink-0 ${balInfo.dotColorClass}`} />
                {balInfo.mainAmountText ? (
                  <span className="font-mono text-xs font-semibold text-emerald-300 tabular-nums">{balInfo.mainAmountText}</span>
                ) : (
                  <span className="font-mono text-[11px] text-slate-300 tabular-nums">{balInfo.statusLabel}</span>
                )}
                <span className={`px-1 py-0.2 text-[9px] font-mono font-semibold rounded border shrink-0 ${balInfo.checkState === 'fresh' ? 'bg-sky-950/70 text-sky-300 border-sky-500/40' : balInfo.checkState === 'stale' ? 'bg-amber-950/70 text-amber-300 border-amber-500/40' : balInfo.checkState === 'error' ? 'bg-rose-950/70 text-rose-300 border-rose-500/40' : 'bg-slate-900 text-slate-400 border-slate-700'}`}>
                  {balInfo.checkLabel}
                </span>
                {balInfo.valueLabel && (
                  <span className={`px-1 py-0.2 text-[9px] font-mono font-semibold rounded border shrink-0 ${balInfo.valueClass === 'funded' ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40' : balInfo.valueClass === 'dust' ? 'bg-amber-950/70 text-amber-200 border-amber-500/40' : 'bg-slate-900 text-slate-400 border-slate-700'}`}>
                    {balInfo.valueLabel}
                  </span>
                )}
              </>
            )}
            {activeBalance?.syncFailed && (
              <span className="px-1 py-0.2 text-[9px] font-mono font-semibold rounded bg-amber-950/80 text-amber-300 border border-amber-500/50 shrink-0" title="Balance checked locally, but owner store write failed to sync">
                Not synced
              </span>
            )}
            <select
              aria-label={`Select chain for ${item.address}`}
              value={rowChain}
              onChange={(e) => setRowChain(e.target.value)}
              className="min-h-[44px] sm:min-h-0 sm:h-4 max-w-[80px] sm:max-w-[68px] rounded border border-slate-800 bg-slate-900 px-1 text-base sm:text-[10px] font-mono text-slate-200 focus:border-sky-500 focus:outline-none cursor-pointer shrink-0"
            >
              {evmChains.map((c) => (
                <option key={c.id} value={c.id}>{c.symbol}</option>
              ))}
            </select>
          </div>
          {!isChecking && balInfo.checkedTimeShort && (
            <span className="text-[9px] font-mono text-slate-400 tabular-nums truncate leading-3">
              Checked {balInfo.checkedTimeShort}{balInfo.activityState ? ` · ${balInfo.activityState}` : ''}{balInfo.activityDetail ? ` (${balInfo.activityDetail})` : ''}
            </span>
          )}
        </div>
      </td>

      {/* Small muted secondary columns (hidden below 1280px / xl) */}
      <td className="hidden xl:table-cell h-14 py-1.5 px-2 font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap align-middle">
        {item.attempts.toLocaleString()}
      </td>
      <td className="hidden xl:table-cell h-14 py-1.5 px-2 font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap align-middle">
        {(item.elapsedMs / 1000).toFixed(2)}s
      </td>
      <td className="hidden xl:table-cell h-14 py-1.5 px-2.5 font-mono text-xs align-middle whitespace-nowrap">
        <CompactSecretView
          secret={item.secretType === 'seed' ? (item.seedPhrase ?? '') : (item.privateKey ?? '')}
          secretType={item.secretType ?? 'key'}
          isRevealed={isRevealed}
          onToggleReveal={() => onToggleReveal(item.id)}
          onHide={onHideReveal}
        />
      </td>

      {/* Sticky right action column: Check Balance and "..." */}
      <td className={`sticky right-0 z-10 h-14 py-1.5 px-2.5 sm:px-3 text-right whitespace-nowrap align-middle border-l border-slate-800/80 transition-colors ${stickyCellBgClass}`}>
        <div className="inline-flex items-center justify-end gap-1.5 shrink-0">
          <span title={checkTooltip} className="inline-flex">
            <button
              type="button"
              disabled={checkDisabled}
              aria-busy={isChecking}
              onClick={() => onCheckRow(item, rowChain)}
              title={checkTooltip}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3 h-3 text-sky-400 shrink-0 ${isChecking ? 'animate-spin' : ''}`} />
              <span>{isChecking ? 'Checking…' : 'Check Balance'}</span>
            </button>
          </span>
          <PortalAddressMenu ariaLabel={`Actions for vanity match ${item.address}`} items={menuItems} menuWidth={204} />
        </div>
      </td>
    </tr>
  )
}
