// components/vault/wallets-storage-popover.tsx — Storage popover containing Sheet routing toggle, Sync, Migrate, Reconcile, Activity log, and status
'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Database, ExternalLink, FileSpreadsheet, Loader2, RefreshCw, UploadCloud } from 'lucide-react'
import { SheetActivityAndReconcileSection, SheetErrorToastHost } from '@/components/vault/sheet-activity-reconcile-panel'
import { SheetRoutingToggle } from '@/components/vault/sheet-routing-toggle'
import { SheetSelfTestPanel } from '@/components/vault/sheet-self-test-panel'
import { useMobileLayer } from '@/hooks/use-mobile-layer'
import { getFailedSheetActivityCount, subscribeSheetActivity } from '@/lib/sheets/activity-reconcile'
import {
  checkSheetPingStatus,
  getInMemorySheetSyncState,
  loadWalletsFromSheet,
  type SheetSyncState,
} from '@/lib/sheets/wallets-sync'

export interface WalletsStoragePopoverProps {
  onWalletsLoaded: () => void
  onOpenMigrate: () => void
}

export const WalletsStoragePopover = ({
  onWalletsLoaded,
  onOpenMigrate,
}: WalletsStoragePopoverProps): React.ReactElement => {
  const [open, setOpen] = useState<boolean>(false)
  const [syncState, setSyncState] = useState<SheetSyncState>(() => getInMemorySheetSyncState())
  const [isSyncing, setIsSyncing] = useState<boolean>(false)
  const [isPinging, setIsPinging] = useState<boolean>(false)
  const [statusText, setStatusText] = useState<string>(() => getInMemorySheetSyncState().lastStatus ?? 'Ready')
  const [overviewUrl, setOverviewUrl] = useState<string | null>(() => getInMemorySheetSyncState().overviewUrl)
  const [todayUrl, setTodayUrl] = useState<string | null>(null)
  const [todayDate, setTodayDate] = useState<string | null>(() => getInMemorySheetSyncState().activeDate)
  const [failedCount, setFailedCount] = useState<number>(() => getFailedSheetActivityCount())
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setFailedCount(getFailedSheetActivityCount())
    return subscribeSheetActivity(() => setFailedCount(getFailedSheetActivityCount()))
  }, [])

  useMobileLayer({ open, onClose: () => setOpen(false), layerRefs: [ref] })

  const handleTogglePopover = (): void => {
    setOpen((prev) => !prev)
  }

  const handlePingSheet = async (): Promise<void> => {
    if (isPinging) return
    setIsPinging(true)
    setStatusText('Checking…')
    try {
      const res = await checkSheetPingStatus()
      setStatusText(res.status)
      if (res.overviewUrl) setOverviewUrl(res.overviewUrl)
      if (res.todayUrl) setTodayUrl(res.todayUrl)
      if (res.todayDate) setTodayDate(res.todayDate)
    } finally {
      setIsPinging(false)
    }
  }

  const handleSyncFromSheet = async (): Promise<void> => {
    if (isSyncing) return
    setIsSyncing(true)
    try {
      const res = await loadWalletsFromSheet({ forceRefresh: true })
      setSyncState(res.state)
      setStatusText(res.state.lastStatus ?? 'OK')
      if (res.state.overviewUrl) setOverviewUrl(res.state.overviewUrl)
      if (res.state.indexItems[0]?.url) { setTodayUrl(res.state.indexItems[0].url); setTodayDate(res.state.indexItems[0].date) }
      onWalletsLoaded()
    } catch (err: unknown) {
      setStatusText(`Error: ${err instanceof Error ? err.message : 'Sync failed'}`)
    } finally {
      setIsSyncing(false)
    }
  }

  const isHealthy = statusText.includes('Online') || statusText.includes('OK')
  const primaryUrl = todayUrl ?? overviewUrl

  return (
    <div ref={ref} className="relative inline-block">
      <SheetErrorToastHost />
      <button
        type="button"
        onClick={handleTogglePopover}
        className="wallets-btn-press inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-800 bg-slate-950 text-slate-200 hover:bg-slate-900 cursor-pointer"
      >
        <Database className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span>Storage</span>
        {failedCount > 0 ? (
          <span title={`${failedCount} Sheet call(s) failed`} className="px-1.5 py-0.5 rounded-full bg-rose-500 text-slate-950 font-mono text-[10px] font-bold leading-none">
            {failedCount}
          </span>
        ) : (
          <span className={`w-2 h-2 rounded-full ${isHealthy ? 'bg-emerald-400' : 'bg-slate-500'}`} />
        )}
        <ChevronDown className="w-3 h-3 text-slate-400" />
      </button>

      {open && (
        <div className="wallets-popover-enter max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:w-auto sm:absolute sm:right-0 sm:mt-1.5 sm:w-96 max-w-[calc(100vw-1.5rem)] max-h-[80dvh] overflow-y-auto z-50 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3.5 space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="font-semibold text-slate-100 flex items-center gap-1.5">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              <span>Storage &amp; Sheet Sync</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-400">
              <span>
                <strong className={isHealthy ? 'text-emerald-300' : 'text-slate-300'}>{statusText}</strong>
                {syncState.totalItems > 0 ? ` (${syncState.totalItems})` : ''}
              </span>
              <button
                type="button"
                disabled={isPinging}
                onClick={() => void handlePingSheet()}
                className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-1 sm:py-0.5 rounded border border-slate-700 bg-slate-950 text-[10px] text-sky-300 hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {isPinging ? '…' : 'Ping'}
              </button>
            </span>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] text-slate-400 block">Active Store Mode</span>
            <SheetRoutingToggle compact />
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button type="button" disabled={isSyncing} onClick={() => void handleSyncFromSheet()} className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded border border-sky-500/40 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50 cursor-pointer disabled:opacity-50 font-mono text-[11px]">
              {isSyncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>Sync Sheet</span>
            </button>
            <button type="button" onClick={() => { setOpen(false); onOpenMigrate() }} className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded border border-emerald-500/40 bg-emerald-950/40 text-emerald-200 hover:bg-emerald-900/50 cursor-pointer font-mono text-[11px]">
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Migrate</span>
            </button>
          </div>

          <SheetActivityAndReconcileSection />
          <SheetSelfTestPanel />

          {primaryUrl && (
            <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">Google Sheet</span>
              <div className="inline-flex items-center gap-2 font-mono text-[11px]">
                <a href={primaryUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-200 hover:underline">
                  <span>{todayDate && primaryUrl === todayUrl ? `Today (${todayDate})` : 'Overview'}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                {overviewUrl && todayUrl && overviewUrl !== todayUrl && (
                  <a href={overviewUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-slate-300 hover:text-white hover:underline">
                    <span>Overview</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
