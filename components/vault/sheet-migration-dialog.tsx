// components/vault/sheet-migration-dialog.tsx — Modal for migrating local vault wallets with secrets to Google Sheets in batches of 200 (or test batch of 5) and verifying per-date counts
'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, ExternalLink, FileSpreadsheet, FlaskConical, Loader2, X, XCircle } from 'lucide-react'
import {
  checkSheetPingStatus,
  migrateMongoWalletsToSheet,
  selectTestBatchWallets,
  type SheetMigrationProgress,
} from '@/lib/sheets/wallets-sync'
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

  const handleStartMigration = async (testBatchLimit?: number): Promise<void> => {
    if (isMigrating) return
    setIsMigrating(true)
    try {
      const targetWallets = typeof testBatchLimit === 'number'
        ? selectTestBatchWallets(wallets, (id) => revealSecret(id), testBatchLimit)
        : wallets
      const res = await migrateMongoWalletsToSheet(targetWallets, (id) => revealSecret(id), (prog) => setProgress({ ...prog }))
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
          <p>Reads each wallet secret via <code className="text-sky-300">revealSecret</code> from the local store, refuses wallets with no secret, sends original <code className="text-sky-300">createdAt</code> in batches of 200, and verifies counts per <code className="text-sky-300">Asia/Ho_Chi_Minh</code> date.</p>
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
          <div className="space-y-2.5 p-3 rounded-lg border border-slate-800 bg-slate-950 font-mono text-xs">
            <div className="flex items-center justify-between gap-2 text-slate-300">
              <span className="text-[11px]">{progress.message}</span>
              <span className="tabular-nums font-semibold text-emerald-300">{pct}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
              <div className="h-full bg-emerald-400 transition-all duration-150" style={{ width: `${pct}%` }} />
            </div>
            {progress.dateComparisons.length > 0 && (
              <div className="pt-1 space-y-1 border-t border-slate-800/80 text-[11px]">
                <div className="text-slate-400 font-semibold">Per-Date Verification (Asia/Ho_Chi_Minh · Sent vs Sheet):</div>
                <div className="max-h-28 overflow-y-auto space-y-1 pr-1">
                  {progress.dateComparisons.map((dc) => (
                    <div key={dc.date} className="flex items-center justify-between text-slate-300">
                      <span>{dc.date}</span>
                      <span className={dc.matched ? 'text-emerald-300' : 'text-amber-300'}>
                        sent {dc.sentCount} / sheet {dc.sheetCount} ({dc.matched ? 'match' : 'diff'})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {progress.refusedNoSecret.length > 0 && (
              <div className="pt-1 space-y-1 border-t border-slate-800/80 text-[11px]">
                <div className="flex items-center gap-1.5 text-amber-300 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Refused {progress.refusedNoSecret.length} wallet(s) with no secret:</span>
                </div>
                <div className="max-h-28 overflow-y-auto space-y-1 pr-1 text-slate-300">
                  {progress.refusedNoSecret.map((rw) => (
                    <div key={rw.id} className="flex items-center justify-between gap-2 truncate">
                      <span className="truncate">{rw.label} ({rw.chain})</span>
                      <span className="text-slate-500 shrink-0">{rw.address.slice(0, 8)}…{rw.address.slice(-6)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {progress.status === 'completed' && (
              <div className="pt-1 flex items-center gap-1.5 text-emerald-300 text-[11px]">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Verified Sheet total: {progress.verifiedSheetTotal ?? progress.succeeded} wallets</span>
              </div>
            )}
            {progress.failed > progress.refusedNoSecret.length && (
              <div className="pt-1 flex items-center gap-1.5 text-rose-300 text-[11px]">
                <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span>{progress.failed - progress.refusedNoSecret.length} upload error(s)</span>
              </div>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800 text-xs">
          <button type="button" disabled={isMigrating} onClick={onClose} className="px-3 py-1.5 rounded border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer disabled:opacity-50">
            {progress?.status === 'completed' ? 'Close' : 'Cancel'}
          </button>
          <button type="button" disabled={isMigrating || wallets.length === 0} onClick={() => void handleStartMigration(5)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-sky-500/50 bg-sky-950/60 text-sky-200 hover:bg-sky-900/70 font-medium cursor-pointer disabled:opacity-50">
            {isMigrating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FlaskConical className="w-3.5 h-3.5 text-sky-400" />}
            <span>Migrate a test batch of 5</span>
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

