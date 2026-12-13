// components/vault/sheet-migration-dialog.tsx — Modal for migrating Vanity & Wordlist wallets (default) or all wallets to Google Sheets with per-date count verification and optional MongoDB cleanup
'use client'

import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, ExternalLink, FileSpreadsheet, FlaskConical, Loader2, Trash2, X, XCircle } from 'lucide-react'
import { needsDeleteConfirmation } from '@/lib/delete-confirmation'
import { filterMigrationWallets, type MigrationWalletScope } from '@/lib/sheets/payload-mappers'
import { checkSheetPingStatus, getInMemorySheetSyncState, type SheetMigrationProgress } from '@/lib/sheets/wallets-sync'
import { deleteMigratedWalletsFromMongo, runMigrationWithSecretLookup } from '@/lib/sheets/migration-secrets'
import { useWalletStore } from '@/store/wallets'
import type { Wallet } from '@/types/wallet'

export interface SheetMigrationDialogProps {
  open: boolean; wallets: readonly Wallet[]; onClose: () => void; onSuccess?: (totalSheetWallets: number) => void
}

export const SheetMigrationDialog = ({ open, wallets, onClose, onSuccess }: SheetMigrationDialogProps): React.ReactElement | null => {
  const revealSecret = useWalletStore((s) => s.revealSecret)
  const softDeleteBulk = useWalletStore((s) => s.softDeleteBulk)
  const [scope, setScope] = useState<MigrationWalletScope>('vanity-wordlist')
  const [prefixFilter, setPrefixFilter] = useState<string>('')
  const [progress, setProgress] = useState<SheetMigrationProgress | null>(null)
  const [isMigrating, setIsMigrating] = useState<boolean>(false)
  const [sheetStatus, setSheetStatus] = useState<string>(() => getInMemorySheetSyncState().lastStatus ?? 'Ready')
  const [overviewUrl, setOverviewUrl] = useState<string | null>(() => getInMemorySheetSyncState().overviewUrl)
  const [confirmMongoDeleteOpen, setConfirmMongoDeleteOpen] = useState<boolean>(false)
  const [isDeletingMongo, setIsDeletingMongo] = useState<boolean>(false)
  const [mongoDeleteResult, setMongoDeleteResult] = useState<{ ok: boolean; text: string } | null>(null)

  const candidateWallets = useMemo(() => filterMigrationWallets(wallets, scope, prefixFilter), [wallets, scope, prefixFilter])

  useEffect(() => {
    if (!open) {
      setProgress(null); setIsMigrating(false); setConfirmMongoDeleteOpen(false); setIsDeletingMongo(false); setMongoDeleteResult(null)
    }
  }, [open])

  const handleCheckSheetStatus = (): void => {
    setSheetStatus('Checking…')
    void checkSheetPingStatus().then((res) => {
      setSheetStatus(res.status)
      if (res.overviewUrl) setOverviewUrl(res.overviewUrl)
    })
  }

  if (!open) return null

  const handleStartMigration = async (testBatchLimit?: number): Promise<void> => {
    if (isMigrating || isDeletingMongo) return
    setIsMigrating(true); setConfirmMongoDeleteOpen(false); setMongoDeleteResult(null)
    try {
      const res = await runMigrationWithSecretLookup({
        wallets: candidateWallets,
        localRevealFn: (id) => revealSecret(id),
        testBatchLimit,
        onProgress: (prog) => setProgress({ ...prog }),
      })
      setIsMigrating(false)
      if (res.verifiedSheetTotal !== null) onSuccess?.(res.verifiedSheetTotal)
    } catch { setIsMigrating(false) }
  }

  const migratedIds = progress?.migratedIds ?? []
  const allDatesMatched = Boolean(
    progress?.status === 'completed' &&
    migratedIds.length > 0 &&
    progress.dateComparisons.length > 0 &&
    progress.dateComparisons.every((dc) => dc.matched) &&
    progress.failed === progress.refusedNoSecret.length
  )

  const handleDeleteFromMongo = async (): Promise<void> => {
    if (isDeletingMongo || migratedIds.length === 0) return
    setIsDeletingMongo(true); setMongoDeleteResult(null)
    try {
      const res = await deleteMigratedWalletsFromMongo(migratedIds, (chunkIds) => {
        softDeleteBulk(chunkIds, [], { skipRemote: true })
      })
      setMongoDeleteResult({
        ok: res.ok,
        text: res.ok ? `Deleted ${res.deletedCount} migrated wallet(s) from MongoDB.` : (res.error ?? 'Failed to delete from MongoDB'),
      })
      if (res.ok) setConfirmMongoDeleteOpen(false)
    } finally { setIsDeletingMongo(false) }
  }

  const pct = progress && progress.total > 0 ? Math.min(100, Math.round((progress.processed / progress.total) * 100)) : 0

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="migrate-to-sheet-title" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 shadow-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm min-w-0">
            <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
            <h3 id="migrate-to-sheet-title" className="truncate">Migrate Wallets to Google Sheet</h3>
          </div>
          <button type="button" disabled={isMigrating || isDeletingMongo} onClick={onClose} aria-label="Close migration dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 rounded disabled:opacity-40 cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
        </div>
        <div className="text-xs text-slate-300 space-y-2.5">
          <p>Selects <strong>Vanity &amp; Wordlist</strong> wallets by default (following the fixed routing rule), reads keys from RAM/batch store, uploads in 200-item chunks, and verifies per-date counts.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-lg border border-slate-800 bg-slate-950/80">
            <label className="space-y-1">
              <span className="block text-[11px] text-slate-400">Source Selection</span>
              <select disabled={isMigrating} value={scope} onChange={(e) => setScope(e.target.value === 'all' ? 'all' : 'vanity-wordlist')} className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded border border-slate-700 bg-slate-900 text-base sm:text-xs text-slate-100">
                <option value="vanity-wordlist">Vanity &amp; Wordlist only (Default)</option>
                <option value="all">All MongoDB wallets</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] text-slate-400">Filter by Source / Batch Prefix</span>
              <input type="text" disabled={isMigrating} value={prefixFilter} onChange={(e) => setPrefixFilter(e.target.value)} placeholder="Optional prefix (e.g. V-, W-, Vanity)" className="w-full min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded border border-slate-700 bg-slate-900 text-base sm:text-xs font-mono text-slate-100" />
            </label>
            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400 pt-1">
              <span>Selected to migrate: <strong className="text-emerald-300">{candidateWallets.length}</strong> / {wallets.length} wallet(s)</span>
              <span className="inline-flex items-center gap-1.5">
                <span>Status: <strong className={sheetStatus.includes('Online') || sheetStatus.includes('OK') ? 'text-emerald-300' : 'text-slate-300'}>{sheetStatus}</strong></span>
                <button type="button" onClick={handleCheckSheetStatus} className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-1.5 py-0.5 rounded border border-slate-700 bg-slate-900 text-[10px] text-sky-300 hover:bg-slate-800 cursor-pointer">Ping</button>
              </span>
            </div>
            {overviewUrl && (
              <div className="sm:col-span-2 flex justify-end text-[11px] font-mono">
                <a href={overviewUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-sky-400 hover:underline"><span>Overview Link</span><ExternalLink className="w-3 h-3" /></a>
              </div>
            )}
          </div>
        </div>
        {progress && (
          <div className="space-y-2.5 p-3 rounded-lg border border-slate-800 bg-slate-950 font-mono text-xs">
            <div className="flex items-center justify-between gap-2 text-slate-300">
              <span className="text-[11px]">{progress.message}</span>
              <span className="tabular-nums font-semibold text-emerald-300">{pct}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden"><div className="h-full bg-emerald-400 transition-all duration-150" style={{ width: `${pct}%` }} /></div>
            {progress.dateComparisons.length > 0 && (
              <div className="pt-1 space-y-1 border-t border-slate-800/80 text-[11px]">
                <div className="text-slate-400 font-semibold">Per-Date Verification (Asia/Ho_Chi_Minh · Sent vs Sheet):</div>
                <div className="max-h-24 overflow-y-auto space-y-1 pr-1">
                  {progress.dateComparisons.map((dc) => (
                    <div key={dc.date} className="flex items-center justify-between text-slate-300">
                      <span>{dc.date}</span>
                      <span className={dc.matched ? 'text-emerald-300' : 'text-amber-300'}>sent {dc.sentCount} / sheet {dc.sheetCount} ({dc.matched ? 'match' : 'diff'})</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {migratedIds.length > 0 && progress.status === 'completed' && (
              <div className="pt-1.5 space-y-1 border-t border-slate-800/80 text-[11px]">
                <div className="text-slate-300 font-semibold">Migrated Wallet IDs ({migratedIds.length}):</div>
                <div className="max-h-24 overflow-y-auto rounded border border-slate-800 bg-slate-900/90 p-2 text-[10px] text-slate-300 break-all space-y-0.5">{migratedIds.map((id) => <div key={id}>{id}</div>)}</div>
              </div>
            )}
            {allDatesMatched && (
              <div className="pt-2 space-y-2 border-t border-slate-800 text-[11px]">
                <p className="text-amber-200 font-sans">Per-date Sheet counts match. Optional: remove these {migratedIds.length} migrated wallet(s) from MongoDB (never deleted automatically).</p>
                {!confirmMongoDeleteOpen ? (
                  <button
                    type="button"
                    disabled={isDeletingMongo}
                    onClick={() => {
                      if (needsDeleteConfirmation(migratedIds.length)) setConfirmMongoDeleteOpen(true)
                      else void handleDeleteFromMongo()
                    }}
                    className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1 rounded border border-rose-500/60 bg-rose-950/60 text-rose-200 hover:bg-rose-900/80 disabled:opacity-40 font-semibold cursor-pointer"
                  >
                    {isDeletingMongo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5 text-rose-400" />}
                    <span>Delete these {migratedIds.length} from MongoDB</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 p-2 rounded border border-rose-500/40 bg-rose-950/30">
                    <span className="text-rose-200 font-sans">Delete {migratedIds.length} migrated wallets from MongoDB?</span>
                    <button type="button" disabled={isDeletingMongo} onClick={() => setConfirmMongoDeleteOpen(false)} className="min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 cursor-pointer">Cancel</button>
                    <button type="button" disabled={isDeletingMongo} onClick={() => void handleDeleteFromMongo()} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1 rounded bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-40 font-semibold cursor-pointer">
                      {isDeletingMongo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                      <span>Delete {migratedIds.length}</span>
                    </button>
                  </div>
                )}
                {mongoDeleteResult && <div className={mongoDeleteResult.ok ? 'text-emerald-300' : 'text-rose-400'}>{mongoDeleteResult.text}</div>}
              </div>
            )}
            {progress.refusedNoSecret.length > 0 && (
              <div className="pt-1 space-y-1 border-t border-slate-800/80 text-[11px]">
                <div className="flex items-center gap-1.5 text-amber-300 font-semibold"><AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" /><span>Refused {progress.refusedNoSecret.length} wallet(s) with no secret:</span></div>
                <div className="max-h-20 overflow-y-auto space-y-1 pr-1 text-slate-300">
                  {progress.refusedNoSecret.map((rw) => (
                    <div key={rw.id} className="flex items-center justify-between gap-2 truncate"><span className="truncate">{rw.label} ({rw.chain})</span><span className="text-slate-500 shrink-0">{rw.address.slice(0, 8)}…{rw.address.slice(-6)}</span></div>
                  ))}
                </div>
              </div>
            )}
            {progress.status === 'completed' && (
              <div className="pt-1 flex items-center gap-1.5 text-emerald-300 text-[11px]"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" /><span>Verified Sheet total: {progress.verifiedSheetTotal ?? progress.succeeded} wallets</span></div>
            )}
            {progress.failed > progress.refusedNoSecret.length && (
              <div className="pt-1 flex items-center gap-1.5 text-rose-300 text-[11px]"><XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" /><span>{progress.failed - progress.refusedNoSecret.length} upload error(s)</span></div>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800 text-xs">
          <button type="button" disabled={isMigrating || isDeletingMongo} onClick={onClose} className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer disabled:opacity-50">{progress?.status === 'completed' ? 'Close' : 'Cancel'}</button>
          <button type="button" disabled={isMigrating || isDeletingMongo || candidateWallets.length === 0} onClick={() => void handleStartMigration(5)} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-sky-500/50 bg-sky-950/60 text-sky-200 hover:bg-sky-900/70 font-medium cursor-pointer disabled:opacity-50">
            {isMigrating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FlaskConical className="w-3.5 h-3.5 text-sky-400" />}<span>Migrate a test batch of 5</span>
          </button>
          <button type="button" disabled={isMigrating || isDeletingMongo || candidateWallets.length === 0} onClick={() => void handleStartMigration()} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-4 py-1.5 rounded font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 cursor-pointer disabled:opacity-50">
            {isMigrating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}<span>{isMigrating ? 'Migrating...' : `Start Migration (${candidateWallets.length})`}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

