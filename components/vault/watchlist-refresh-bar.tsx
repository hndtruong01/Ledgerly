// components/vault/watchlist-refresh-bar.tsx — Toolbar strip for Lists selector, Check selected / Refresh watchlist in batches of 50 with pause/resume/cancel, configurable pause (0-600s), configurable quota, custom RPC URL, and grouped error causes
'use client'

import { AlertTriangle, BookmarkCheck, BookmarkMinus, Clock, Layers, Pause, Play, RefreshCw, Server, XCircle } from 'lucide-react'
import { NamedListsSelector } from '@/components/vault/named-lists-selector'
import { DEFAULT_BATCH_PAUSE_SEC, MANAGED_CHECK_BATCH_SIZE, MAX_BATCH_PAUSE_SEC, MIN_BATCH_PAUSE_SEC, type FailedAddressCheckItem, type ManagedCheckProgress } from '@/lib/addresses/paged-check-runner'
import { getConfiguredHourlyCheckCap, HOURLY_CHECK_CAP, resolveEffectiveHourlyCap, setConfiguredHourlyCheckCap, type RpcErrorCause } from '@/lib/rpc'

export const WATCHLIST_BATCH_SIZE = MANAGED_CHECK_BATCH_SIZE
export type WatchlistRefreshSummary = ManagedCheckProgress

export interface WatchlistRefreshBarProps {
  viewMode: 'all' | 'watchlist'; onViewModeChange: (mode: 'all' | 'watchlist') => void
  activeListId?: string; onSelectList?: (listId: string) => void
  addressBookCount?: number; listCounts?: Record<string, number>
  totalWalletsCount: number; trackedCount: number; watchlistCursor?: number
  selectedCount?: number; maxRefreshBatch?: number; isRefreshingBatch?: boolean
  onCheckSelected?: () => void; hourlyQuotaLeft?: number; onQuotaConfigChange?: () => void
  isRefreshingWatchlist: boolean; isPaused?: boolean; onPauseWatchlist?: () => void; onResumeWatchlist?: () => void
  pauseBetweenBatchesSec?: number; onPauseBetweenBatchesChange?: (sec: number) => void
  customRpcUrl?: string; onCustomRpcUrlChange?: (url: string) => void
  cooldownSec: number; summary: WatchlistRefreshSummary | null
  onRefreshWatchlist: () => void; onRefreshWatchlistPagedAll?: () => void; onCancelWatchlist: () => void
  batchFilter: string; batchTotalCount: number; batchTrackedCount: number
  onTrackBatchSlice: (startIndex: number, endIndex: number) => void; onUntrackBatch: () => void
}

const CAUSE_META: ReadonlyArray<{ cause: RpcErrorCause; label: string; badgeClass: string }> = [
  { cause: 'rate_limited', label: 'Rate limited', badgeClass: 'bg-amber-950/60 border-amber-700/70 text-amber-200' },
  { cause: 'timeout', label: 'Timeout', badgeClass: 'bg-orange-950/60 border-orange-700/70 text-orange-200' },
  { cause: 'bad_rpc', label: 'Bad RPC', badgeClass: 'bg-rose-950/60 border-rose-700/70 text-rose-200' },
]

export const WatchlistRefreshBar = ({
  viewMode, onViewModeChange, activeListId = 'all', onSelectList, addressBookCount = 0, listCounts = {},
  totalWalletsCount, trackedCount, selectedCount = 0, maxRefreshBatch = WATCHLIST_BATCH_SIZE, isRefreshingBatch = false,
  onCheckSelected, hourlyQuotaLeft, onQuotaConfigChange, isRefreshingWatchlist, isPaused = false, onPauseWatchlist, onResumeWatchlist,
  pauseBetweenBatchesSec = DEFAULT_BATCH_PAUSE_SEC, onPauseBetweenBatchesChange, customRpcUrl = '', onCustomRpcUrlChange,
  cooldownSec, summary, onRefreshWatchlist, onRefreshWatchlistPagedAll, onCancelWatchlist,
  batchFilter, batchTotalCount, batchTrackedCount, onTrackBatchSlice, onUntrackBatch,
}: WatchlistRefreshBarProps): React.ReactElement => {
  const progressPct = summary && summary.total > 0 ? Math.min(100, Math.round((summary.completed / summary.total) * 100)) : 0
  const activeCooldown = summary?.waitingCooldownSec && summary.waitingCooldownSec > 0 ? summary.waitingCooldownSec : cooldownSec
  const isAnyRunning = isRefreshingWatchlist || isRefreshingBatch
  const quotaConfig = getConfiguredHourlyCheckCap()
  const effectiveCap = resolveEffectiveHourlyCap({ customRpcUrl: customRpcUrl.trim() || undefined })
  const isUnlimited = !Number.isFinite(effectiveCap)
  const quotaSelectValue = quotaConfig.unlimited ? 'unlimited' : quotaConfig.cap === null ? 'auto' : String(quotaConfig.cap)

  const handleQuotaSelect = (val: string): void => {
    if (val === 'unlimited') setConfiguredHourlyCheckCap({ cap: null, unlimited: true })
    else if (val === 'auto') setConfiguredHourlyCheckCap({ cap: null, unlimited: false })
    else setConfiguredHourlyCheckCap({ cap: Number(val) || HOURLY_CHECK_CAP, unlimited: false })
    onQuotaConfigChange?.()
  }

  return (
    <div className="px-4 sm:px-5 py-3 border-b border-slate-800 bg-slate-950/70 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center rounded-md border border-slate-800 bg-slate-900/90 p-0.5">
            <button type="button" onClick={() => onViewModeChange('all')} className={`wallets-btn-press px-3 py-1.5 text-xs font-semibold rounded cursor-pointer ${viewMode === 'all' && activeListId === 'all' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'}`}>
              All Wallets ({totalWalletsCount})
            </button>
            <button type="button" onClick={() => onViewModeChange('watchlist')} className={`wallets-btn-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded cursor-pointer ${viewMode === 'watchlist' ? 'bg-emerald-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'}`}>
              <BookmarkCheck className="w-3.5 h-3.5" /><span>Watchlist ({trackedCount})</span>
            </button>
          </div>

          {onSelectList && (
            <NamedListsSelector activeListId={activeListId} onSelectList={onSelectList} watchlistCount={trackedCount} addressBookCount={addressBookCount} listCounts={listCounts} />
          )}

          {hourlyQuotaLeft !== undefined && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-400 tabular-nums">
              <span>Hourly quota:</span>
              <strong className={isUnlimited || hourlyQuotaLeft > 0 ? 'text-sky-300' : 'text-rose-400'}>
                {isUnlimited ? (customRpcUrl.trim() ? 'Unlimited (custom RPC)' : 'Unlimited') : `${hourlyQuotaLeft}/${effectiveCap} remaining`}
              </strong>
              <select
                aria-label="Configure hourly balance check quota"
                value={quotaSelectValue}
                onChange={(e) => handleQuotaSelect(e.target.value)}
                className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[10px] text-slate-200 cursor-pointer"
                title="Configurable hourly quota (defaults to unlimited when custom RPC URL is set, otherwise 60/hr; failed requests do not count)"
              >
                <option value="auto">Auto ({customRpcUrl.trim() ? 'Unlimited' : '60/hr'})</option>
                <option value="60">60 / hr</option>
                <option value="200">200 / hr</option>
                <option value="1000">1000 / hr</option>
                <option value="unlimited">Unlimited</option>
              </select>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1 text-[11px] text-slate-300 bg-slate-900/80 border border-slate-800 rounded px-2 py-1" title="Pause between batches of 50 (0-600 seconds)">
            <Clock className="w-3 h-3 text-sky-400" />
            <span>Pause (s):</span>
            <input
              type="number" min={MIN_BATCH_PAUSE_SEC} max={MAX_BATCH_PAUSE_SEC} value={pauseBetweenBatchesSec}
              onChange={(e) => {
                const parsed = Number(e.target.value)
                const safe = Number.isFinite(parsed) ? Math.min(MAX_BATCH_PAUSE_SEC, Math.max(MIN_BATCH_PAUSE_SEC, Math.round(parsed))) : DEFAULT_BATCH_PAUSE_SEC
                onPauseBetweenBatchesChange?.(safe)
              }}
              className="w-14 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-xs font-mono text-slate-100"
            />
          </label>

          {onCustomRpcUrlChange && (
            <label className="inline-flex items-center gap-1 text-[11px] text-slate-300 bg-slate-900/80 border border-slate-800 rounded px-2 py-1" title="Optional custom RPC URL override for balance checks (defaults hourly quota to unlimited)">
              <Server className="w-3 h-3 text-indigo-400 shrink-0" />
              <input
                type="url" value={customRpcUrl} onChange={(e) => onCustomRpcUrlChange(e.target.value)}
                placeholder="Optional custom RPC URL..."
                className="w-40 bg-transparent text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />
            </label>
          )}

          {activeCooldown > 0 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono text-amber-300 bg-amber-950/40 border border-amber-800/60 rounded tabular-nums">
              <Clock className="w-3 h-3 text-amber-400" />
              <span>{summary?.rateLimitAutoPaused ? `Rate-limit pause (${activeCooldown}s · retry #${summary.rateLimitRetryCount})` : `Next batch in ${activeCooldown}s`}</span>
            </span>
          )}

          {onCheckSelected && (
            <button
              type="button" disabled={selectedCount === 0 || isAnyRunning} onClick={onCheckSelected}
              title={`Check selected wallets in batches of ${maxRefreshBatch} through the hardened RPC queue`}
              className="wallets-btn-press inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingBatch && !isPaused ? 'animate-spin' : ''}`} />
              <span>{isRefreshingBatch ? `Checked ${summary?.completed ?? 0}/${summary?.total ?? selectedCount}...` : selectedCount > maxRefreshBatch ? `Check selected (${selectedCount} · ${maxRefreshBatch}/batch)` : `Check selected (${selectedCount})`}</span>
            </button>
          )}

          <button
            type="button" disabled={trackedCount === 0 || isAnyRunning} onClick={onRefreshWatchlist}
            title="Refresh tracked wallets in batches of 50 through the hardened queue"
            className="wallets-btn-press inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 rounded-md cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingWatchlist && !isPaused ? 'animate-spin' : ''}`} />
            <span>{isRefreshingWatchlist ? `Checked ${summary?.completed ?? 0}/${summary?.total ?? trackedCount}...` : `Refresh watchlist (${trackedCount})`}</span>
          </button>

          {onRefreshWatchlistPagedAll && trackedCount > WATCHLIST_BATCH_SIZE && !isAnyRunning && (
            <button
              type="button" disabled={isAnyRunning} onClick={onRefreshWatchlistPagedAll}
              title="Run sequential batches of 50 across all tracked wallets with configurable pause between batches"
              className="wallets-btn-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-200 bg-emerald-950/70 hover:bg-emerald-900 border border-emerald-500/40 disabled:opacity-40 rounded-md cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
              <span>Refresh all ({trackedCount} · 50/batch)</span>
            </button>
          )}

          {isAnyRunning && (
            <>
              {!isPaused ? (
                <button type="button" onClick={onPauseWatchlist} className="wallets-btn-press inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-amber-300 bg-amber-950/60 hover:bg-amber-900/70 border border-amber-800/70 rounded-md cursor-pointer">
                  <Pause className="w-3.5 h-3.5" /><span>Pause</span>
                </button>
              ) : (
                <button type="button" onClick={onResumeWatchlist} className="wallets-btn-press inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-emerald-300 bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-800/70 rounded-md cursor-pointer">
                  <Play className="w-3.5 h-3.5" /><span>Resume</span>
                </button>
              )}
              <button type="button" onClick={onCancelWatchlist} className="wallets-btn-press inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-300 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-800/70 rounded-md cursor-pointer">
                <XCircle className="w-3.5 h-3.5" /><span>Cancel</span>
              </button>
            </>
          )}
        </div>
      </div>

      {batchFilter !== 'all' && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 rounded-md border border-sky-500/30 bg-sky-950/20 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-slate-200">
            <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>Batch <span className="font-mono font-semibold text-sky-300">{batchFilter}</span> ({batchTotalCount} saved, {batchTrackedCount} tracked)</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={batchTotalCount === 0} onClick={() => onTrackBatchSlice(0, batchTotalCount)} className="wallets-btn-press inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-300 bg-emerald-950/50 hover:bg-emerald-900/60 border border-emerald-800/70 rounded cursor-pointer disabled:opacity-40">
              <BookmarkCheck className="w-3.5 h-3.5" /><span>Track batch ({batchTotalCount})</span>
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
            <span className="text-slate-200 tabular-nums">
              {summary.progressLine} ({progressPct}%) · Batch {summary.currentBatch}/{summary.totalBatches}
              {summary.isPaused ? ' · Paused' : ''}{summary.cancelled ? ' · Cancelled' : ''}
            </span>
            <div className="flex flex-wrap items-center gap-2 tabular-nums">
              <span className="px-2 py-0.5 rounded bg-emerald-950/50 border border-emerald-800/60 text-emerald-300">Funded: {summary.funded}</span>
              <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200">Zero: {summary.zero}</span>
              <span className="px-2 py-0.5 rounded bg-rose-950/50 border border-rose-800/60 text-rose-300">Errors: {summary.errors}</span>
              {summary.notSyncedCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950/70 border border-amber-700/70 text-amber-300 font-semibold">
                  <AlertTriangle className="w-3 h-3" /> Not synced ({summary.notSyncedCount})
                </span>
              )}
            </div>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-800">
            <div className="h-full bg-emerald-400 transition-all duration-200" style={{ width: `${progressPct}%` }} />
          </div>
          {summary.failedItems.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1 text-[11px] font-mono">
              {CAUSE_META.map(({ cause, label, badgeClass }) => {
                const items: FailedAddressCheckItem[] = summary.errorsByCause[cause]
                if (items.length === 0) return null
                return (
                  <div key={cause} className={`rounded border p-2 space-y-1 ${badgeClass}`}>
                    <div className="font-semibold flex items-center justify-between"><span>{label}</span><span>{items.length} failed</span></div>
                    <ul className="space-y-0.5 max-h-24 overflow-y-auto text-[10px]">
                      {items.map((item) => (
                        <li key={item.rowKey} className="truncate" title={`${item.address} (${item.chain}): ${item.statusCode ? `HTTP ${item.statusCode} · ` : ''}${item.message}`}>
                          <span className="font-semibold">{item.address.slice(0, 8)}…{item.address.slice(-4)}</span>: {item.statusCode ? `HTTP ${item.statusCode} — ` : ''}{item.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
