// components/vault/watchlist-refresh-bar.tsx — Dedicated toolbar strip for Check selected (managed batches of 20), Refresh watchlist, Refresh all (paged), and batch slice tracking
'use client'

import { useState } from 'react'
import { BookmarkCheck, BookmarkMinus, Clock, Layers, RefreshCw, XCircle } from 'lucide-react'
import { MANAGED_CHECK_BATCH_SIZE, type ManagedCheckProgress } from '@/lib/addresses/paged-check-runner'

export const MAX_WATCHLIST_WALLETS = 500
export const WATCHLIST_BATCH_SIZE = MANAGED_CHECK_BATCH_SIZE

export type WatchlistRefreshSummary = ManagedCheckProgress

export interface WatchlistRefreshBarProps {
  viewMode: 'all' | 'watchlist'
  onViewModeChange: (mode: 'all' | 'watchlist') => void
  totalWalletsCount: number
  trackedCount: number
  watchlistCursor?: number
  selectedCount?: number
  maxRefreshBatch?: number
  isRefreshingBatch?: boolean
  onCheckSelected?: () => void
  hourlyQuotaLeft?: number
  isRefreshingWatchlist: boolean
  cooldownSec: number
  summary: WatchlistRefreshSummary | null
  onRefreshWatchlist: () => void
  onRefreshWatchlistPagedAll?: () => void
  onCancelWatchlist: () => void
  batchFilter: string
  batchTotalCount: number
  batchTrackedCount: number
  onTrackBatchSlice: (startIndex: number, endIndex: number) => void
  onUntrackBatch: () => void
}

const formatCooldown = (seconds: number): string => {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return mins > 0 ? `${mins}m ${secs.toString().padStart(2, '0')}s` : `${secs}s`
}

export const WatchlistRefreshBar = ({
  viewMode, onViewModeChange, totalWalletsCount, trackedCount, watchlistCursor = 0,
  selectedCount = 0, maxRefreshBatch = WATCHLIST_BATCH_SIZE, isRefreshingBatch = false,
  onCheckSelected, hourlyQuotaLeft, isRefreshingWatchlist, cooldownSec, summary,
  onRefreshWatchlist, onRefreshWatchlistPagedAll, onCancelWatchlist,
  batchFilter, batchTotalCount, batchTrackedCount, onTrackBatchSlice, onUntrackBatch,
}: WatchlistRefreshBarProps): React.ReactElement => {
  const [selectedSliceIndex, setSelectedSliceIndex] = useState<number>(0)

  const sliceOptions = Array.from(
    { length: Math.max(1, Math.ceil(batchTotalCount / MAX_WATCHLIST_WALLETS)) },
    (_, idx) => {
      const start = idx * MAX_WATCHLIST_WALLETS
      const end = Math.min(start + MAX_WATCHLIST_WALLETS, batchTotalCount)
      return { index: idx, start, end, label: `${start + 1}–${end}${idx === 0 ? ' (First 500 · Default)' : ''}` }
    }
  )
  const safeSlice = sliceOptions[selectedSliceIndex] ?? sliceOptions[0]
  const progressPct = summary && summary.total > 0 ? Math.min(100, Math.round((summary.completed / summary.total) * 100)) : 0
  const safeCursor = trackedCount > 0 ? watchlistCursor % trackedCount : 0
  const nextSliceEnd = Math.min(trackedCount, safeCursor + WATCHLIST_BATCH_SIZE)
  const activeCooldown = summary?.waitingCooldownSec && summary.waitingCooldownSec > 0 ? summary.waitingCooldownSec : cooldownSec
  const isAnyRunning = isRefreshingWatchlist || isRefreshingBatch

  return (
    <div className="px-4 sm:px-5 py-3 border-b border-slate-800 bg-slate-950/70 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center rounded-md border border-slate-800 bg-slate-900/90 p-0.5">
            <button
              type="button" onClick={() => onViewModeChange('all')}
              className={`wallets-btn-press px-3 py-1.5 text-xs font-semibold rounded cursor-pointer ${viewMode === 'all' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'}`}
            >
              All Wallets ({totalWalletsCount})
            </button>
            <button
              type="button" onClick={() => onViewModeChange('watchlist')}
              className={`wallets-btn-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded cursor-pointer ${viewMode === 'watchlist' ? 'bg-emerald-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'}`}
            >
              <BookmarkCheck className="w-3.5 h-3.5" />
              <span>Watchlist ({trackedCount}/{MAX_WATCHLIST_WALLETS})</span>
            </button>
          </div>

          {hourlyQuotaLeft !== undefined && (
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              Hourly quota: <strong className={hourlyQuotaLeft > 0 ? 'text-sky-300' : 'text-rose-400'}>{hourlyQuotaLeft}/60 remaining</strong>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeCooldown > 0 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono text-amber-300 bg-amber-950/40 border border-amber-800/60 rounded tabular-nums">
              <Clock className="w-3 h-3 text-amber-400" />
              <span>Cooldown: {formatCooldown(activeCooldown)}</span>
            </span>
          )}

          {onCheckSelected && (
            <button
              type="button"
              disabled={selectedCount === 0 || isAnyRunning || cooldownSec > 0}
              onClick={onCheckSelected}
              title={`Check selected wallets in managed sequential batches of ${maxRefreshBatch} through the hardened RPC queue (2 concurrent, 60s cache, hourly quota respected)`}
              className="wallets-btn-press inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingBatch ? 'animate-spin' : ''}`} />
              <span>
                {isRefreshingBatch
                  ? `Checked ${summary?.completed ?? 0}/${summary?.total ?? selectedCount}...`
                  : cooldownSec > 0
                    ? `Check selected (${formatCooldown(cooldownSec)})`
                    : selectedCount > maxRefreshBatch
                      ? `Check selected (${selectedCount} · ${maxRefreshBatch}/batch)`
                      : `Check selected (${selectedCount})`}
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={trackedCount === 0 || isAnyRunning || cooldownSec > 0}
            onClick={onRefreshWatchlist}
            title="Refresh next batch of up to 20 tracked wallets through the hardened queue"
            className="wallets-btn-press inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 rounded-md cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingWatchlist ? 'animate-spin' : ''}`} />
            <span>
              {isRefreshingWatchlist
                ? `Checked ${summary?.completed ?? 0}/${summary?.total ?? trackedCount}...`
                : cooldownSec > 0
                  ? `Refresh watchlist (${formatCooldown(cooldownSec)})`
                  : trackedCount > WATCHLIST_BATCH_SIZE
                    ? `Refresh watchlist (${safeCursor + 1}–${nextSliceEnd} of ${trackedCount})`
                    : `Refresh watchlist (${trackedCount})`}
            </span>
          </button>

          {onRefreshWatchlistPagedAll && trackedCount > WATCHLIST_BATCH_SIZE && !isAnyRunning && (
            <button
              type="button"
              disabled={isAnyRunning || cooldownSec > 0}
              onClick={onRefreshWatchlistPagedAll}
              title="Run sequential batches of 20 across all tracked wallets with hardened queue and 60s cache reuse"
              className="wallets-btn-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-200 bg-emerald-950/70 hover:bg-emerald-900 border border-emerald-500/40 disabled:opacity-40 rounded-md cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
              <span>Refresh all (paged · {trackedCount})</span>
            </button>
          )}

          {isAnyRunning && (
            <button
              type="button" onClick={onCancelWatchlist}
              className="wallets-btn-press inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-300 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-800/70 rounded-md cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
          )}
        </div>
      </div>

      {batchFilter !== 'all' && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 rounded-md border border-sky-500/30 bg-sky-950/20 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-slate-200">
            <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>
              Batch <span className="font-mono font-semibold text-sky-300">{batchFilter}</span> ({batchTotalCount} saved, {batchTrackedCount} tracked · max {MAX_WATCHLIST_WALLETS})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {batchTotalCount > MAX_WATCHLIST_WALLETS && (
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
                <span>Which {MAX_WATCHLIST_WALLETS}:</span>
                <select value={selectedSliceIndex} onChange={(e) => setSelectedSliceIndex(Number(e.target.value))} className="px-2 py-1 text-xs font-mono bg-slate-950 border border-slate-700 rounded text-slate-100">
                  {sliceOptions.map((opt) => <option key={opt.index} value={opt.index}>Wallets {opt.label}</option>)}
                </select>
              </label>
            )}
            <button type="button" disabled={batchTotalCount === 0} onClick={() => onTrackBatchSlice(safeSlice.start, safeSlice.end)} className="wallets-btn-press inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-300 bg-emerald-950/50 hover:bg-emerald-900/60 border border-emerald-800/70 rounded cursor-pointer disabled:opacity-40">
              <BookmarkCheck className="w-3.5 h-3.5" /><span>Track batch{batchTotalCount > MAX_WATCHLIST_WALLETS ? ` (${safeSlice.start + 1}–${safeSlice.end})` : ''}</span>
            </button>
            <button type="button" disabled={batchTrackedCount === 0} onClick={onUntrackBatch} className="wallets-btn-press inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-300 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded cursor-pointer disabled:opacity-40">
              <BookmarkMinus className="w-3.5 h-3.5" /><span>Untrack batch</span>
            </button>
          </div>
        </div>
      )}

      {summary && summary.total > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
            <span className="text-slate-300 tabular-nums">
              Checked {summary.completed}/{summary.total} ({progressPct}%) · Batch {summary.currentBatch}/{summary.totalBatches}
              {' · '}Quota left: {summary.hourlyQuotaLeft}/{summary.hourlyQuotaCap}
              {summary.waitingCooldownSec && summary.waitingCooldownSec > 0 ? ` · Next batch in ${formatCooldown(summary.waitingCooldownSec)}` : ''}
              {summary.quotaStopped ? ' · Paused (Hourly quota reached)' : ''}
              {summary.cancelled ? ' · Cancelled' : ''}
            </span>
            <div className="flex flex-wrap items-center gap-2 tabular-nums">
              <span className="px-2 py-0.5 rounded bg-emerald-950/50 border border-emerald-800/60 text-emerald-300">Funded: {summary.funded}</span>
              <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200">Zero: {summary.zero}</span>
              <span className="px-2 py-0.5 rounded bg-rose-950/50 border border-rose-800/60 text-rose-300">Errors: {summary.errors}</span>
            </div>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-800">
            <div className="h-full bg-emerald-400 transition-all duration-200" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      )}
    </div>
  )
}
