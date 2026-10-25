// components/vault/vanity-result-row.tsx — Single row for Vanity Discovered Matches with per-row chain selector next to Check, Check all chains action, and 15s Reveal
'use client'

import { useEffect, useState } from 'react'
import { Check, Copy, Eye, EyeOff, Layers, RefreshCw } from 'lucide-react'
import { RowSecretRevealPanel } from '@/components/vault/row-secret-reveal-panel'
import { classifyWalletBalance, hasPositiveBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
import type { VanityMatchEntry } from '@/components/vault/vanity-results-list'
import { getChainRegistryEntry } from '@/lib/chains/registry'
import type { ChainConfig } from '@/types/wallet'

const renderHighlightedAddress = (item: VanityMatchEntry): React.ReactElement => {
  const body = item.address.slice(2)
  const ranges = [...(item.highlightRanges || [])].sort((a, b) => a[0] - b[0])
  const segments: Array<{ text: string; highlighted: boolean }> = []
  let cursor = 0
  for (const [start, end] of ranges) {
    const s = Math.max(cursor, Math.min(40, start))
    const e = Math.max(s, Math.min(40, end))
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
          <span key={idx} className="text-emerald-300 font-bold bg-emerald-950/80 px-0.5 rounded border border-emerald-600/50">
            {seg.text}
          </span>
        ) : (
          <span key={idx}>{seg.text}</span>
        )
      )}
    </span>
  )
}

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
}: VanityResultRowProps): React.ReactElement => {
  const [copiedAddr, setCopiedAddr] = useState<boolean>(false)
  const [rowChain, setRowChain] = useState<string>(defaultChain)

  useEffect(() => { setRowChain(defaultChain) }, [defaultChain])

  const entry = getChainRegistryEntry(rowChain, evmChains)
  const activeBalance = chainBalancesMap?.[`${rowChain.toLowerCase()}:${item.address.toLowerCase()}`] ?? balance
  const isChecking = Boolean(activeBalance?.isRefreshing)
  const isFunded = hasPositiveBalance(activeBalance)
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

  return (
    <>
      <tr
        style={{ scrollMarginTop: 'calc(3.5rem + var(--vanity-toolbar-h, 64px) + 2.5rem)' }}
        className={`scroll-mt-[calc(3.5rem+var(--vanity-toolbar-h,64px)+2.5rem)] transition-colors ${
          isFunded
            ? 'bg-emerald-950/30 hover:bg-emerald-950/40'
            : selected
              ? 'bg-sky-950/20 hover:bg-slate-900/70'
              : 'hover:bg-slate-900/70'
        }`}
      >
        <td className="py-2.5 px-3 w-10">
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleSelect(item.id)}
            aria-label={`Select ${item.address}`}
            className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer"
          />
        </td>
        <td className="py-2.5 px-3 w-[250px] truncate">
          <div className="flex flex-col gap-0.5 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="inline-flex items-center gap-1 px-1 py-0.2 text-[9px] font-mono rounded border border-slate-700 bg-slate-900 text-slate-300 shrink-0">
                <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
                <span>{entry.symbol}</span>
              </span>
              {renderHighlightedAddress(item)}
              {isFunded && (
                <span className="px-1.5 py-0.2 text-[9px] font-bold uppercase rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">
                  Funded · Pinned
                </span>
              )}
            </div>
            <span className="text-[10px] font-mono text-emerald-400 truncate">{item.matchedPattern}</span>
          </div>
        </td>
        <td className="py-2.5 px-3 w-20 font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap truncate">
          {item.attempts.toLocaleString()}
        </td>
        <td className="py-2.5 px-3 w-16 font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap truncate">
          {(item.elapsedMs / 1000).toFixed(2)}s
        </td>
        <td className="py-2.5 px-3 w-36 whitespace-nowrap">
          <div
            title={balInfo.tooltip}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-slate-800/90 bg-slate-950/80 cursor-help max-w-full truncate"
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${balInfo.dotColorClass}`} />
            {balInfo.mainAmountText ? (
              <span className="font-mono text-xs font-semibold text-emerald-300 tabular-nums truncate">
                {balInfo.mainAmountText}
              </span>
            ) : (
              <span className="font-mono text-[11px] text-slate-400 tabular-nums truncate">
                {balInfo.statusLabel}
              </span>
            )}
            <span className="px-1 py-0.2 text-[9px] font-mono rounded bg-slate-900 text-slate-400 border border-slate-800 shrink-0">
              {entry.symbol}
            </span>
          </div>
        </td>
        <td className="py-2.5 px-3 w-36 font-mono text-xs whitespace-nowrap truncate">
          {isRevealed ? (
            <span className="inline-flex items-center gap-1.5 text-amber-300 font-semibold select-none">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              <span>Revealed below</span>
            </span>
          ) : (
            <span className="text-slate-500 select-none">0x••••••••••••••••</span>
          )}
        </td>
        <td className="py-2.5 px-3 w-64 text-right whitespace-nowrap">
          <div className="inline-flex items-center justify-end gap-1">
            <select
              aria-label={`Select chain to check for ${item.address}`}
              value={rowChain}
              onChange={(e) => setRowChain(e.target.value)}
              className="h-6 max-w-[84px] rounded border border-slate-800 bg-slate-950 px-1 text-[10px] font-mono text-slate-200 focus:border-sky-500 focus:outline-none cursor-pointer"
            >
              {evmChains.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>
              ))}
            </select>
            <button
              type="button"
              disabled={isGeneratorRunning || isChecking || remainingChecks <= 0}
              onClick={() => onCheckRow(item, rowChain)}
              title={`Check ${entry.name} (${entry.symbol}) balance`}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 text-sky-400 ${isChecking ? 'animate-spin' : ''}`} />
              <span>Check</span>
            </button>
            <button
              type="button"
              disabled={isGeneratorRunning || remainingChecks <= 0}
              onClick={() => onCheckAllChains(item)}
              title="Check all enabled EVM chains"
              className="inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-medium text-emerald-300 bg-slate-950 border border-emerald-500/40 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <Layers className="w-3 h-3 text-emerald-400" />
              <span>All</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyAddress()}
              className="inline-flex items-center gap-1 px-1.5 py-1 text-[11px] text-slate-200 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer"
            >
              {copiedAddr ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={() => onToggleReveal(item.id)}
              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                isRevealed
                  ? 'text-amber-200 bg-amber-950/60 border-amber-500/60 hover:bg-amber-900/50'
                  : 'text-emerald-300 bg-emerald-950/50 border-emerald-700/60 hover:bg-emerald-900/50'
              }`}
            >
              {isRevealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
              <span>{isRevealed ? 'Hide' : 'Reveal'}</span>
            </button>
          </div>
        </td>
      </tr>
      {isRevealed && (
        <RowSecretRevealPanel
          colSpan={7}
          secret={item.privateKey}
          label="Revealed Private Key (In-Memory Only)"
          onClose={onHideReveal}
        />
      )}
    </>
  )
}
