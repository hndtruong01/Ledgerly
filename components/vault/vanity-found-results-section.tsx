// components/vault/vanity-found-results-section.tsx — Collapsible address-only Found Matches section grouped by Target Group with windowing & New badges
'use client'

import React, { useCallback, useMemo, useState } from 'react'
import { ArrowDownRight, CheckCircle2, ChevronDown, ChevronRight, Layers } from 'lucide-react'
import { VanityFoundMatchCard } from '@/components/vault/vanity-found-match-card'
import {
  buildFoundMatchGroups, computeFoundWindow, flattenFoundMatchGroups,
  FOUND_ITEM_HEIGHT_PX, FOUND_WINDOW_THRESHOLD,
} from '@/lib/vanity-found-matches'
import type { TargetGroupStats, VanityMatchSummaryInput } from '@/lib/vanity-patterns-data'
import type { VanityPatternInput, VanityTargetGroup } from '@/lib/vanity-rules'

export interface VanityFoundResultsSectionProps {
  results: readonly VanityMatchSummaryInput[]
  patterns?: readonly VanityPatternInput[]
  targetGroups?: readonly VanityTargetGroup[]
  groupStats?: readonly TargetGroupStats[]
  onlyHasResults: boolean
  onToggleHasResults: () => void
  onJumpToResults?: () => void
}

const FOUND_VIEWPORT_HEIGHT_PX = 380

export const VanityFoundResultsSection = ({
  results, patterns = [], targetGroups = [], groupStats = [],
  onlyHasResults, onToggleHasResults, onJumpToResults,
}: VanityFoundResultsSectionProps): React.ReactElement => {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false)
  const [seenIds, setSeenIds] = useState<Set<string>>(() => new Set())
  const [scrollTop, setScrollTop] = useState<number>(0)

  const handleMarkSeen = useCallback((id: string): void => {
    setSeenIds((prev) => {
      if (prev.has(id)) return prev
      const next = new Set(prev)
      next.add(id)
      return next
    })
  }, [])

  const handleMarkAllSeen = useCallback((): void => {
    setSeenIds(new Set(results.map((r) => r.id)))
  }, [results])

  const buckets = useMemo(
    () => buildFoundMatchGroups({ results, patterns, targetGroups, groupStats, seenIds, onlyHasResults }),
    [results, patterns, targetGroups, groupStats, seenIds, onlyHasResults]
  )
  const virtualItems = useMemo(() => flattenFoundMatchGroups(buckets), [buckets])
  const isWindowed = virtualItems.length > FOUND_WINDOW_THRESHOLD
  const win = useMemo(
    () => computeFoundWindow(virtualItems, scrollTop, FOUND_VIEWPORT_HEIGHT_PX, FOUND_ITEM_HEIGHT_PX, 4),
    [virtualItems, scrollTop]
  )
  const unseenTotal = useMemo(() => buckets.reduce((sum, b) => sum + b.unseenCount, 0), [buckets])

  return (
    <section id="vanity-found-section" aria-label="Found vanity matches" className="rounded-lg border border-emerald-500/35 bg-slate-950/90 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" aria-expanded={!isCollapsed} onClick={() => setIsCollapsed((c) => !c)} className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 text-xs text-left cursor-pointer group">
          {isCollapsed ? <ChevronRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
          <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${results.length > 0 ? 'text-emerald-400' : 'text-slate-500'}`} />
          <span className="font-semibold text-slate-100 group-hover:text-emerald-300 motion-reduce:transition-none transition-colors">Found results</span>
          <span className={`px-1.5 py-0.5 rounded font-mono text-[11px] tabular-nums border ${results.length > 0 ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-300' : 'border-slate-800 bg-slate-900 text-slate-400'}`}>
            {results.length}
          </span>
          {unseenTotal > 0 && (
            <span className="px-1.5 py-0.5 rounded font-mono text-[10px] border border-emerald-400/50 bg-emerald-950/70 text-emerald-200 motion-safe:animate-pulse">
              {unseenTotal} New
            </span>
          )}
        </button>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {unseenTotal > 0 && (
            <button type="button" onClick={handleMarkAllSeen} className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded border border-slate-800 bg-slate-900 text-slate-300 hover:text-white font-mono cursor-pointer whitespace-nowrap">
              Mark seen
            </button>
          )}
          <button
            type="button"
            aria-pressed={onlyHasResults}
            onClick={onToggleHasResults}
            className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded border font-mono cursor-pointer whitespace-nowrap ${
              onlyHasResults ? 'border-emerald-500/70 bg-emerald-950/70 text-emerald-200 font-semibold' : 'border-slate-800 bg-slate-900 text-slate-300 hover:text-white'
            }`}
          >
            Has results
          </button>
          {results.length > 0 && onJumpToResults && (
            <button type="button" onClick={onJumpToResults} className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded border border-sky-500/40 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50 font-medium cursor-pointer whitespace-nowrap">
              <span>Keys &amp; Save ({results.length})</span>
              <ArrowDownRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {!isCollapsed && (
        buckets.length === 0 ? (
          <p className="text-[11px] font-mono text-slate-400">
            No matches found yet. Matched addresses appear here grouped by target group without exposing keys or seeds.
          </p>
        ) : (
          <div onScroll={isWindowed ? (e) => setScrollTop(e.currentTarget.scrollTop) : undefined} className={isWindowed ? 'max-h-[380px] overflow-y-auto pr-1 space-y-1.5' : 'space-y-1.5'}>
            {win.topSpacerPx > 0 && <div style={{ height: win.topSpacerPx }} aria-hidden="true" />}
            {win.visibleItems.map((item) =>
              item.kind === 'header' ? (
                <div key={item.key} data-found-group-header={item.groupId} className="flex items-center justify-between gap-2 px-2 py-1 rounded border border-slate-800/80 bg-slate-900/90 text-[11px] font-mono">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-sky-200 truncate">
                    <Layers className="w-3 h-3 text-sky-400 shrink-0" />
                    <span className="truncate">{item.groupName}</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 shrink-0 tabular-nums">
                    {item.hitCount} hit{item.hitCount === 1 ? '' : 's'}
                  </span>
                </div>
              ) : (
                <VanityFoundMatchCard key={item.key} card={item.card} onCopyAddress={handleMarkSeen} onDismissNew={handleMarkSeen} />
              )
            )}
            {win.bottomSpacerPx > 0 && <div style={{ height: win.bottomSpacerPx }} aria-hidden="true" />}
          </div>
        )
      )}
    </section>
  )
}
