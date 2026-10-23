// components/vault/vanity-result-row.tsx — Single row for Vanity Discovered Matches with Balance status dot, manual Check button, and 15s Reveal
'use client'

import { useEffect, useState } from 'react'
import { Check, Copy, Eye, EyeOff, RefreshCw } from 'lucide-react'
import { classifyWalletBalance, hasPositiveBalance, type RowBalanceState } from '@/components/vault/wallet-balance-types'
import type { VanityMatchEntry } from '@/components/vault/vanity-results-list'

const REVEAL_SECONDS = 15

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
    <span className="font-mono text-xs text-slate-200">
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
  selected: boolean
  balance?: RowBalanceState
  isGeneratorRunning: boolean
  remainingChecks: number
  onToggleSelect: (id: string) => void
  onCheckRow: (item: VanityMatchEntry) => void
}

export const VanityResultTableRow = ({
  item,
  selected,
  balance,
  isGeneratorRunning,
  remainingChecks,
  onToggleSelect,
  onCheckRow,
}: VanityResultRowProps): React.ReactElement => {
  const [isRevealed, setIsRevealed] = useState<boolean>(false)
  const [secondsLeft, setSecondsLeft] = useState<number>(0)
  const [copied, setCopied] = useState<'addr' | 'key' | null>(null)

  const isChecking = Boolean(balance?.isRefreshing)
  const isFunded = hasPositiveBalance(balance)
  const balInfo = classifyWalletBalance(balance)

  useEffect(() => {
    if (!isRevealed) return
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) { setIsRevealed(false); return 0 }
        return prev - 1
      })
    }, 1000)
    const onVis = (): void => {
      if (document.visibilityState === 'hidden') { setIsRevealed(false); setSecondsLeft(0) }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [isRevealed])

  const handleCopy = async (text: string, kind: 'addr' | 'key'): Promise<void> => {
    await navigator.clipboard.writeText(text)
    setCopied(kind)
    setTimeout(() => setCopied(null), 1600)
  }

  return (
    <tr className={`transition-colors ${isFunded ? 'bg-emerald-950/30 hover:bg-emerald-950/40' : selected ? 'bg-sky-950/20 hover:bg-slate-900/70' : 'hover:bg-slate-900/70'}`}>
      <td className="py-2.5 px-3 w-9">
        <input type="checkbox" checked={selected} onChange={() => onToggleSelect(item.id)} aria-label={`Select ${item.address}`} className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer" />
      </td>
      <td className="py-2.5 px-3 whitespace-nowrap">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-1.5">
            {renderHighlightedAddress(item)}
            {isFunded && (
              <span className="px-1.5 py-0.2 text-[9px] font-bold uppercase rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                Funded · Pinned
              </span>
            )}
          </div>
          <span className="text-[10px] font-mono text-emerald-400">{item.matchedPattern}</span>
        </div>
      </td>
      <td className="py-2.5 px-3 font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">{item.attempts.toLocaleString()}</td>
      <td className="py-2.5 px-3 font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">{(item.elapsedMs / 1000).toFixed(2)}s</td>
      <td className="py-2.5 px-3 whitespace-nowrap">
        <div title={balInfo.tooltip} className="inline-flex items-center gap-2 px-2 py-1 rounded border border-slate-800/90 bg-slate-950/80 cursor-help">
          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${balInfo.dotColorClass}`} />
          {balInfo.mainAmountText ? (
            <span className="font-mono text-xs font-semibold text-emerald-300 tabular-nums">{balInfo.mainAmountText}</span>
          ) : (
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">{balInfo.statusLabel}</span>
          )}
        </div>
      </td>
      <td className="py-2.5 px-3 font-mono text-xs text-amber-300 whitespace-nowrap">
        {isRevealed ? <span className="break-all">{item.privateKey}</span> : <span className="text-slate-500 select-none">0x••••••••••••••••••••••••</span>}
      </td>
      <td className="py-2.5 px-3 text-right whitespace-nowrap">
        <div className="inline-flex items-center justify-end gap-1.5">
          <button type="button" disabled={isGeneratorRunning || isChecking || remainingChecks <= 0} onClick={() => onCheckRow(item)} title={isGeneratorRunning ? 'Stop generator before checking balances' : 'Check ETH, USDT, and USDC balance (public address only)'} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 disabled:opacity-40 cursor-pointer">
            <RefreshCw className={`w-3 h-3 text-sky-400 ${isChecking ? 'animate-spin' : ''}`} />
            <span>Check</span>
          </button>
          <button type="button" onClick={() => void handleCopy(item.address, 'addr')} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-200 bg-slate-950 border border-slate-800 rounded hover:bg-slate-800 cursor-pointer">
            {copied === 'addr' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copied === 'addr' ? 'Copied' : 'Copy'}</span>
          </button>
          <button type="button" onClick={() => { if (isRevealed) { setIsRevealed(false); setSecondsLeft(0) } else { setIsRevealed(true); setSecondsLeft(REVEAL_SECONDS) } }} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-300 bg-emerald-950/50 border border-emerald-700/60 rounded hover:bg-emerald-900/50 cursor-pointer">
            {isRevealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
            <span>{isRevealed ? `Hide (${secondsLeft}s)` : 'Reveal (15s)'}</span>
          </button>
          {isRevealed && (
            <button type="button" onClick={() => void handleCopy(item.privateKey, 'key')} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-amber-300 bg-amber-950/40 border border-amber-700/60 rounded hover:bg-amber-900/50 cursor-pointer">
              {copied === 'key' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>Key</span>
            </button>
          )}
        </div>
      </td>
    </tr>
  )
}
