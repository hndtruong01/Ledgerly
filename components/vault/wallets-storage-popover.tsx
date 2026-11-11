// components/vault/wallets-storage-popover.tsx — Storage popover containing Sheet routing toggle, Sync from Sheet, Migrate to Sheet, Overview link, and status
'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Database, ExternalLink, FileSpreadsheet, Loader2, RefreshCw, UploadCloud } from 'lucide-react'
import { SheetRoutingToggle } from '@/components/vault/sheet-routing-toggle'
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
  const [statusText, setStatusText] = useState<string>('Checking…')
  const [overviewUrl, setOverviewUrl] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    void checkSheetPingStatus().then((res) => {
      setStatusText(res.status)
      if (res.overviewUrl) setOverviewUrl(res.overviewUrl)
    })
  }, [])

  useEffect(() => {
    if (!open) return
    const onOutside = (e: MouseEvent): void => {
      if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [open])

  const handleSyncFromSheet = async (): Promise<void> => {
    if (isSyncing) return
    setIsSyncing(true)
    try {
      const res = await loadWalletsFromSheet()
      setSyncState(res.state)
      setStatusText(res.state.lastStatus ?? 'OK')
      if (res.state.overviewUrl) setOverviewUrl(res.state.overviewUrl)
      onWalletsLoaded()
    } catch (err: unknown) {
      setStatusText(`Error: ${err instanceof Error ? err.message : 'Sync failed'}`)
    } finally {
      setIsSyncing(false)
    }
  }

  const isHealthy = statusText.includes('Online') || statusText.includes('OK')

  return (
    <div ref={ref} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="wallets-btn-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-800 bg-slate-950 text-slate-200 hover:bg-slate-900 cursor-pointer"
      >
        <Database className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span>Storage</span>
        <span className={`w-2 h-2 rounded-full ${isHealthy ? 'bg-emerald-400' : 'bg-slate-500'}`} />
        <ChevronDown className="w-3 h-3 text-slate-400" />
      </button>

      {open && (
        <div className="wallets-popover-enter absolute right-0 mt-1.5 w-80 z-50 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3.5 space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="font-semibold text-slate-100 flex items-center gap-1.5">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              <span>Storage &amp; Sheet Sync</span>
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              <strong className={isHealthy ? 'text-emerald-300' : 'text-slate-300'}>{statusText}</strong>
              {syncState.totalItems > 0 ? ` (${syncState.totalItems})` : ''}
            </span>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] text-slate-400 block">Active Store Mode</span>
            <SheetRoutingToggle compact />
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void handleSyncFromSheet()}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded border border-sky-500/40 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50 cursor-pointer disabled:opacity-50 font-mono text-[11px]"
            >
              {isSyncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>Sync Sheet</span>
            </button>

            <button
              type="button"
              onClick={() => { setOpen(false); onOpenMigrate() }}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded border border-emerald-500/40 bg-emerald-950/40 text-emerald-200 hover:bg-emerald-900/50 cursor-pointer font-mono text-[11px]"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Migrate</span>
            </button>
          </div>

          {overviewUrl && (
            <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
              <span className="text-[11px] text-slate-400">Google Sheet Workbook</span>
              <a
                href={overviewUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-200 hover:underline font-mono text-[11px]"
              >
                <span>Overview</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
