// components/vault/sheet-migration-dialog.tsx — Modal for migrating MongoDB wallets to Google Sheets in batches of 200, verifying counts, and showing Overview link
'use client'

import { useEffect, useState } from 'react'
import { CheckCircle2, ExternalLink, FileSpreadsheet, Loader2, X, XCircle } from 'lucide-react'
import { checkSheetPingStatus, migrateMongoWalletsToSheet, type SheetMigrationProgress } from '@/lib/sheets/wallets-sync'
import { useWalletStore } from '@/store/wallets'
import type { Wallet } from '@/types/wallet'

export interface SheetMigrationDialogProps {
  open: boolean; wallets: readonly Wallet[]; onClose: () => void; onSuccess?: (totalSheetWallets: number) => void
}

export const SheetMigrationDialog = ({ open, wallets, onClose, onSuccess }: SheetMigrationDialogProps): React.ReactElement | null => {
  const revealSecret = useWalletStore((s) => s.revealSecret)
  const [progress, setProgress] = useState<SheetMigrationProgress | null>(null)
  const [isMigrating, setIsMigrating] = useState<boolean>(false)
  const [sheetStatus, setSheetStatus] = useState<string>('Checking…')
  const [overviewUrl, setOverviewUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!open) { setProgress(null); setIsMigrating(false); return }
    void checkSheetPingStatus().then((res) => {
      setSheetStatus(res.status)
      if (res.overviewUrl) setOverviewUrl(res.overviewUrl)
    })
  }, [open])

  if (!open) return null

  const handleStartMigration = async (): Promise<void> => {
    if (isMigrating) return
    setIsMigrating(true)
    try {
      const res = await migrateMongoWalletsToSheet(wallets, (id) => revealSecret(id), (prog) => setProgress({ ...prog }))
      setIsMigrating(false)
      if (res.verifiedSheetTotal !== null) onSuccess?.(res.verifiedSheetTotal)
    } catch { setIsMigrating(false) }
  }

  const pct = progress && progress.total > 0 ? Math.min(100, Math.round((progress.processed / progress.total) * 100)) : 0

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="migrate-to-sheet-title" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-xl border border-slate-700 bg-slate-900 shadow-2xl p-5 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm">
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            <h3 id="migrate-to-sheet-title">Migrate Wallets to Google Sheet</h3>
          </div>
          <button type="button" disabled={isMigrating} onClick={onClose} className="p-1 text-slate-400 hover:text-slate-200 rounded disabled:opacity-40 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="text-xs text-slate-300 space-y-2">
          <p>Sends all <strong className="text-sky-300">{wallets.length}</strong> wallets from your database to your Google Sheet in batches of 200 items, and verifies the resulting count.</p>
          <div className="p-2.5 rounded-lg border border-slate-800 bg-slate-950/70 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
            <span>Last Sheet Status: <strong className={sheetStatus.includes('Online') ? 'text-emerald-300' : 'text-slate-300'}>{sheetStatus}</strong></span>
            {overviewUrl && (
              <a href={overviewUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-sky-400 hover:underline">
                <span>Overview Link</span><ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
        {progress && (
          <div className="space-y-2 p-3 rounded-lg border border-slate-800 bg-slate-950 font-mono text-xs">
            <div className="flex items-center justify-between text-slate-300">
              <span>{progress.message}</span>
              <span className="tabular-nums font-semibold text-emerald-300">{pct}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
              <div className="h-full bg-emerald-400 transition-all duration-150" style={{ width: `${pct}%` }} />
            </div>
            {progress.status === 'completed' && (
              <div className="pt-1 flex items-center gap-1.5 text-emerald-300 text-[11px]">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Verified count: {progress.verifiedSheetTotal ?? progress.succeeded} wallets in Sheet</span>
              </div>
            )}
            {progress.failed > 0 && (
              <div className="pt-1 flex items-center gap-1.5 text-rose-300 text-[11px]">
                <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span>{progress.failed} item(s) failed</span>
              </div>
            )}
          </div>
        )}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800 text-xs">
          <button type="button" disabled={isMigrating} onClick={onClose} className="px-3 py-1.5 rounded border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer disabled:opacity-50">
            {progress?.status === 'completed' ? 'Close' : 'Cancel'}
          </button>
          <button type="button" disabled={isMigrating || wallets.length === 0} onClick={() => void handleStartMigration()} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 cursor-pointer disabled:opacity-50">
            {isMigrating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{isMigrating ? 'Migrating...' : 'Start Migration (200/chunk)'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
