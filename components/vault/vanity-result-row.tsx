// components/vault/vanity-result-row.tsx — Single row for Vanity Discovered Matches with ERC-8117 support, Specialness Score badge, PortalAddressMenu, and 15s Reveal
'use client'

import { useMemo, useState } from 'react'
import { Check, Copy, ExternalLink, Eye, EyeOff, Layers, RefreshCw } from 'lucide-react'
import { Eip8117Address, useEip8117Format } from '@/components/ui/eip8117-address'
import { PortalAddressMenu, type PortalAddressMenuItem } from '@/components/ui/portal-address-menu'
import { ActivityTypeBadge } from '@/components/vault/activity-type-badge'
import { RowSecretRevealPanel } from '@/components/vault/row-secret-reveal-panel'
import { classifyWalletBalance, hasPositiveBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
import type { VanityMatchEntry } from '@/components/vault/vanity-results-list'
import { getExplorerAddressUrl } from '@/lib/activity-rpc'
import { getChainRegistryEntry } from '@/lib/chains/registry'
import { countLeadingZeroNibbles } from '@/lib/eip8117'
import { buildWalletAddressProfile } from '@/lib/wallet-analytics'
import type { ChainConfig } from '@/types/wallet'

const renderHighlightedAddress = (item: VanityMatchEntry, eip8117Enabled: boolean): React.ReactElement => {
  if (eip8117Enabled && countLeadingZeroNibbles(item.address) >= 4) {
    return <Eip8117Address address={item.address} className="text-xs text-slate-200 truncate" />
  }
  const body = item.address.slice(2)
  const ranges = [...(item.highlightRanges || [])].sort((a, b) => a[0] - b[0])
  const segments: Array<{ text: string; highlighted: boolean }> = []
  let cursor = 0
  for (const [start, end] of ranges) {
    const s = Math.max(cursor, Math.min(40, start)), e = Math.max(s, Math.min(40, end))
    if (s > cursor) segments.push({ text: body.slice(cursor, s), highlighted: false })
    if (e > s) segments.push({ text: body.slice(s, e), highlighted: true })
    cursor = e
  }
  if (cursor < 40) segments.push({ text: body.slice(cursor), highlighted: false })

  return (
    <span className="font-mono text-xs text-slate-200 truncate">
      <span className="text-slate-500">0x</span>
      {segments.map((seg, idx) =>
        seg.highlighted ? (
          <span key={idx} className="text-emerald-300 font-bold bg-emerald-950/80 px-0.5 rounded border border-emerald-600/50">{seg.text}</span>
        ) : (
          <span key={idx}>{seg.text}</span>
        )
      )}
    </span>
  )
}

export interface VanityResultRowProps {
  item: VanityMatchEntry; defaultChain: string; evmChains: ChainConfig[]; selected: boolean; isRevealed: boolean
  balance?: RowBalanceState; chainBalancesMap?: Record<string, RowBalanceState>; isGeneratorRunning: boolean; remainingChecks: number
  onToggleSelect: (id: string) => void; onToggleReveal: (id: string) => void; onHideReveal: () => void
  onCheckRow: (item: VanityMatchEntry, targetChain?: string) => void; onCheckAllChains: (item: VanityMatchEntry) => void
}

export const VanityResultTableRow = ({
  item, defaultChain, evmChains, selected, isRevealed, balance, chainBalancesMap, isGeneratorRunning, remainingChecks,
  onToggleSelect, onToggleReveal, onHideReveal, onCheckRow, onCheckAllChains,
}: VanityResultRowProps): React.ReactElement => {
  const [copiedAddr, setCopiedAddr] = useState<boolean>(false)
  const [copiedKey, setCopiedKey] = useState<boolean>(false)
  const [rowChain, setRowChain] = useState<string>(defaultChain)
  const [prevChain, setPrevChain] = useState<string>(defaultChain)
  const { enabled: eip8117Enabled } = useEip8117Format()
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
    try { await navigator.clipboard.writeText(item.address); setCopiedAddr(true); setTimeout(() => setCopiedAddr(false), 1500) }
    catch { setCopiedAddr(false) }
  }

  const handleCopyKey = async (): Promise<void> => {
    try { await navigator.clipboard.writeText(item.privateKey); setCopiedKey(true); setTimeout(() => setCopiedKey(false), 1500) }
    catch { setCopiedKey(false) }
  }

  const menuItems: PortalAddressMenuItem[] = [
    { id: 'check-all', label: 'Check all chains', icon: <Layers className="w-3.5 h-3.5 text-emerald-400 shrink-0" />, tone: 'emerald', disabled: isGeneratorRunning || remainingChecks <= 0, onSelect: () => onCheckAllChains(item) },
    { id: 'copy-addr', label: copiedAddr ? 'Copied address' : 'Copy address', icon: copiedAddr ? <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />, onSelect: () => void handleCopyAddress() },
    { id: 'copy-key', label: copiedKey ? 'Copied private key' : 'Copy private key', icon: copiedKey ? <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Copy className="w-3.5 h-3.5 text-amber-400 shrink-0" />, tone: 'amber', onSelect: () => void handleCopyKey() },
    { id: 'explorer', label: `Open in ${entry.name} Explorer`, icon: <ExternalLink className="w-3.5 h-3.5 text-sky-400 shrink-0" />, tone: 'sky', href: getExplorerAddressUrl(rowChain, item.address) },
    { id: 'reveal', label: isRevealed ? 'Hide Full Key Panel' : 'Expand Full Key Panel', icon: isRevealed ? <EyeOff className="w-3.5 h-3.5 shrink-0" /> : <Eye className="w-3.5 h-3.5 shrink-0" />, tone: 'amber', onSelect: () => onToggleReveal(item.id) },
  ]

  return (
    <>
      <tr className={`transition-colors ${isFunded ? 'bg-emerald-950/30 hover:bg-emerald-950/40' : selected ? 'bg-sky-950/20 hover:bg-slate-900/70' : 'hover:bg-slate-900/70'}`}>
        <td className="py-2.5 px-2 sm:px-3 w-8 sm:w-10 align-middle">
          <input type="checkbox" checked={selected} onChange={() => onToggleSelect(item.id)} aria-label={`Select ${item.address}`} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
        </td>
        <td className="py-2.5 px-2 sm:px-3 min-w-[160px] max-w-[240px] truncate align-middle">
          <div className="flex flex-col gap-0.5 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="inline-flex items-center gap-1 px-1 py-0.2 text-[9px] font-mono rounded border border-slate-700 bg-slate-900 text-slate-300 shrink-0">
                <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
                <span>{entry.symbol}</span>
              </span>
              {renderHighlightedAddress(item, eip8117Enabled)}
              {item.syncStatus === 'Saved' && <span className="px-1.5 py-0.2 text-[9px] font-mono font-semibold rounded bg-emerald-950/80 text-emerald-300 border border-emerald-500/40 shrink-0">Saved in DB</span>}
              {item.syncStatus === 'Pending' && <span className="px-1.5 py-0.2 text-[9px] font-mono font-semibold rounded bg-sky-950/80 text-sky-300 border border-sky-500/40 shrink-0">Saving…</span>}
              {item.syncStatus === 'Local only' && <span className="px-1.5 py-0.2 text-[9px] font-mono font-semibold rounded bg-amber-950/80 text-amber-300 border border-amber-500/40 shrink-0">Local only</span>}
              {isFunded && <span className="px-1.5 py-0.2 text-[9px] font-bold uppercase rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">Funded</span>}
            </div>
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              {item.matchedLabel ? (
                <>
                  <span className="px-1.5 py-0.2 rounded bg-amber-500/20 border border-amber-500/40 text-[10px] font-mono font-semibold text-amber-200 shrink-0">
                    {item.matchedLabel}
                  </span>
                  <span className="text-[10px] font-mono text-emerald-400 truncate">({item.matchedPattern})</span>
                </>
              ) : (
                <span className="text-[10px] font-mono text-emerald-400 truncate">{item.matchedPattern}</span>
              )}
              <span title={profile.traitProbabilityReadout} className="px-1.5 py-0.2 rounded bg-sky-950/80 border border-sky-500/40 text-[10px] font-mono font-semibold text-sky-200 shrink-0">
                Score {profile.specialnessScore}/100
              </span>
              <ActivityTypeBadge chain={rowChain} address={item.address} compact />
            </div>
          </div>
        </td>
        <td className="hidden lg:table-cell py-2.5 px-2.5 font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap align-middle">{item.attempts.toLocaleString()}</td>
        <td className="hidden lg:table-cell py-2.5 px-2.5 font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap align-middle">{(item.elapsedMs / 1000).toFixed(2)}s</td>
        <td className="py-2.5 px-2 sm:px-2.5 min-w-[115px] whitespace-nowrap align-middle">
          <div title={balInfo.tooltip} className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-slate-800/90 bg-slate-950/80 cursor-help max-w-full truncate">
            <span className={`w-2 h-2 rounded-full shrink-0 ${balInfo.dotColorClass}`} />
            {balInfo.mainAmountText ? <span className="font-mono text-xs font-semibold text-emerald-300 tabular-nums truncate">{balInfo.mainAmountText}</span> : <span className="font-mono text-[11px] text-slate-400 tabular-nums truncate">{balInfo.statusLabel}</span>}
            <span className="px-1 py-0.2 text-[9px] font-mono rounded bg-slate-900 text-slate-400 border border-slate-800 shrink-0">{entry.symbol}</span>
          </div>
        </td>
        <td className="py-2.5 px-2 sm:px-2.5 min-w-[160px] max-w-[220px] font-mono text-xs align-middle">
          <div className="inline-flex items-center gap-1.5 max-w-full">
            <span title={item.privateKey} className="text-amber-300 text-[11px] truncate select-all">{item.privateKey}</span>
            <button type="button" onClick={() => void handleCopyKey()} title="Copy Private Key" className="inline-flex items-center justify-center p-1 text-[10px] text-amber-200 bg-slate-950 border border-amber-500/40 rounded hover:bg-amber-950/60 cursor-pointer shrink-0">
              {copiedKey ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            </button>
          </div>
        </td>
        <td className="py-2.5 px-2 sm:px-3 text-right whitespace-nowrap align-middle">
          <div className="inline-flex items-center justify-end gap-1 shrink-0">
            <select aria-label={`Select chain for ${item.address}`} value={rowChain} onChange={(e) => setRowChain(e.target.value)} className="h-6 max-w-[78px] rounded border border-slate-800 bg-slate-950 px-1 text-[10px] font-mono text-slate-200 focus:border-sky-500 focus:outline-none cursor-pointer shrink-0">
              {evmChains.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>)}
            </select>
            <button type="button" disabled={isGeneratorRunning || isChecking || remainingChecks <= 0} onClick={() => onCheckRow(item, rowChain)} title={`Check ${entry.name} (${entry.symbol}) balance`} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer shrink-0">
              <RefreshCw className={`w-3 h-3 text-sky-400 shrink-0 ${isChecking ? 'animate-spin' : ''}`} /><span>Check</span>
            </button>
            <button type="button" onClick={() => onToggleReveal(item.id)} title={isRevealed ? 'Hide Full Key Panel' : 'Expand Full Key Panel'} className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border cursor-pointer shrink-0 ${isRevealed ? 'bg-amber-950/80 border-amber-500/60 text-amber-200' : 'bg-slate-950 border-slate-800 text-amber-300 hover:bg-slate-800'}`}>
              {isRevealed ? <EyeOff className="w-3 h-3 shrink-0" /> : <Eye className="w-3 h-3 shrink-0" />}<span>{isRevealed ? 'Hide' : 'Full Key'}</span>
            </button>
            <button type="button" onClick={() => void handleCopyAddress()} title="Copy address" className="inline-flex items-center justify-center p-1 text-[11px] text-slate-200 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer shrink-0">
              {copiedAddr ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            </button>
            <PortalAddressMenu ariaLabel={`Actions for vanity match ${item.address}`} items={menuItems} menuWidth={204} />
          </div>
        </td>
      </tr>
      {isRevealed && <RowSecretRevealPanel colSpan={7} secret={item.privateKey} label="Private Key (Saved in Database)" onClose={onHideReveal} />}
    </>
  )
}
