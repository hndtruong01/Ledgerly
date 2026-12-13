// components/vault/vanity-found-match-card.tsx — Memoized address-only Found Match card (no secrets; highlights matched characters, group badge, attempts, time, copy & New badge)
'use client'

import React, { useState } from 'react'
import { Check, Copy, Sparkles } from 'lucide-react'
import { CompactAddressView } from '@/components/vault/compact-address-view'
import type { FoundMatchCardData } from '@/lib/vanity-found-matches'

export interface VanityFoundMatchCardProps {
  card: FoundMatchCardData
  onCopyAddress?: (id: string) => void
  onDismissNew?: (id: string) => void
}

const formatDuration = (ms: number): string => {
  if (!Number.isFinite(ms) || ms < 0) return '0.0s'
  if (ms < 1000) return `${Math.round(ms)}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`
  const mins = Math.floor(ms / 60_000)
  const secs = Math.round((ms % 60_000) / 1000)
  return `${mins}m ${secs}s`
}

const VanityFoundMatchCardInner = ({
  card,
  onCopyAddress,
  onDismissNew,
}: VanityFoundMatchCardProps): React.ReactElement => {
  const [copied, setCopied] = useState<boolean>(false)

  const handleCopy = async (): Promise<void> => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(card.address)
      }
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
    onCopyAddress?.(card.id)
  }

  return (
    <article
      data-found-card={card.id}
      data-found-group-id={card.groupId}
      onClick={() => { if (card.isNew) onDismissNew?.(card.id) }}
      className={`p-2.5 rounded-md border flex flex-col gap-1.5 min-w-0 motion-reduce:transition-none transition-colors ${
        card.isNew
          ? 'border-emerald-500/60 bg-emerald-950/25'
          : 'border-slate-800 bg-slate-900/75'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {card.isNew && (
            <span
              data-new-badge={card.id}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/60 text-[10px] font-mono font-semibold text-emerald-200 shrink-0 motion-safe:animate-pulse"
            >
              <Sparkles className="w-2.5 h-2.5" />
              <span>New</span>
            </span>
          )}
          <CompactAddressView address={card.address} highlightRanges={card.highlightRanges} />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <span
            data-group-badge={card.groupId}
            className={`text-[10px] font-mono px-1.5 py-0.5 rounded border truncate max-w-[110px] ${
              card.groupId === 'ungrouped'
                ? 'bg-slate-950 border-slate-700 text-slate-300'
                : 'bg-sky-950/60 border-sky-500/40 text-sky-200'
            }`}
          >
            {card.groupName}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              void handleCopy()
            }}
            aria-label={`Copy found address ${card.address}`}
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-0.5 rounded border border-slate-700 bg-slate-950 text-[10px] font-mono text-slate-200 hover:border-emerald-500/60 hover:text-emerald-200 cursor-pointer whitespace-nowrap"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400 tabular-nums">
        <span className="truncate text-emerald-300" title={card.matchedPatternLabel}>
          {card.matchedPatternLabel}
        </span>
        <span className="shrink-0 text-slate-300">
          {card.attempts.toLocaleString()} tries · {formatDuration(card.elapsedMs)}
        </span>
      </div>
    </article>
  )
}

export const VanityFoundMatchCard = React.memo(VanityFoundMatchCardInner)
