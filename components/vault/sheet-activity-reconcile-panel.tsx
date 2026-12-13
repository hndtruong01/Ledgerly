// components/vault/sheet-activity-reconcile-panel.tsx — Sheet activity log (last 50 calls in memory), per-date Reconcile report, and unknown_action/busy toast host
'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, GitCompare, Loader2, Trash2, X } from 'lucide-react'
import {
  clearSheetActivityLog,
  dismissSheetErrorToast,
  getSheetActivityLog,
  getSheetErrorToasts,
  reconcileLedgerlyWithSheet,
  type SheetActivityLogEntry,
  type SheetErrorToast,
  type SheetReconcileReport,
  subscribeSheetActivity,
  subscribeSheetErrorToasts,
} from '@/lib/sheets/activity-reconcile'
import { selectWallets, useWalletStore } from '@/store/wallets'

export const SheetErrorToastHost = (): React.ReactElement | null => {
  const [toasts, setToasts] = useState<SheetErrorToast[]>(() => getSheetErrorToasts())
  useEffect(() => {
    setToasts(getSheetErrorToasts())
    return subscribeSheetErrorToasts(() => setToasts(getSheetErrorToasts()))
  }, [])
  if (toasts.length === 0) return null

  return (
    <div role="region" aria-label="Sheet Error Notifications" className="fixed left-0 right-0 sm:left-auto sm:right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 z-50 flex flex-col gap-2 sm:max-w-md w-full pointer-events-none px-3">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="alert"
          className={`pointer-events-auto flex items-start justify-between gap-2.5 px-3.5 py-2.5 rounded-lg border shadow-2xl text-xs font-mono ${
            t.kind === 'unknown_action' ? 'bg-rose-950/95 border-rose-500/80 text-rose-100' : 'bg-amber-950/95 border-amber-500/80 text-amber-100'
          }`}
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className={`w-4 h-4 shrink-0 mt-0.5 ${t.kind === 'unknown_action' ? 'text-rose-400' : 'text-amber-400'}`} />
            <div className="min-w-0">
              <div className="font-semibold uppercase text-[10px] opacity-80">{t.kind} · {t.action}</div>
              <div className="text-[11px] leading-snug break-words">{t.message}</div>
            </div>
          </div>
          <button type="button" onClick={() => dismissSheetErrorToast(t.id)} aria-label="Dismiss toast" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-0.5 text-slate-300 hover:text-white cursor-pointer shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  )
}

export const SheetActivityAndReconcileSection = (): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const [log, setLog] = useState<SheetActivityLogEntry[]>(() => getSheetActivityLog())
  const [isReconciling, setIsReconciling] = useState<boolean>(false)
  const [reconcileError, setReconcileError] = useState<string | null>(null)
  const [report, setReport] = useState<SheetReconcileReport | null>(null)

  useEffect(() => {
    setLog(getSheetActivityLog())
    return subscribeSheetActivity(() => setLog(getSheetActivityLog()))
  }, [])

  const failedCount = log.filter((e) => !e.ok).length

  const handleRunReconcile = async (): Promise<void> => {
    if (isReconciling) return
    setIsReconciling(true)
    setReconcileError(null)
    try { setReport(await reconcileLedgerlyWithSheet(wallets)) }
    catch (err: unknown) { setReconcileError(err instanceof Error ? err.message : 'Reconcile failed') }
    finally { setIsReconciling(false) }
  }

  return (
    <div className="space-y-2.5 pt-2 border-t border-slate-800 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-slate-200">Per-Date Reconciliation</span>
        <button type="button" disabled={isReconciling} onClick={() => void handleRunReconcile()} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-indigo-500/40 bg-indigo-950/40 text-indigo-200 hover:bg-indigo-900/50 cursor-pointer disabled:opacity-50 font-mono text-[11px]">
          {isReconciling ? <Loader2 className="w-3 h-3 animate-spin" /> : <GitCompare className="w-3 h-3" />}
          <span>{isReconciling ? 'Reconciling…' : 'Reconcile'}</span>
        </button>
      </div>
      {reconcileError && <div className="p-2 rounded border border-rose-700/60 bg-rose-950/40 text-rose-200 font-mono text-[11px]">{reconcileError}</div>}
      {report && (
        <div className="rounded border border-slate-800 bg-slate-950 p-2 space-y-1.5 max-h-40 overflow-y-auto font-mono text-[11px]">
          <div className="flex items-center justify-between text-[10px] text-slate-400 border-b border-slate-800 pb-1">
            <span>Expected: {report.totalExpected} · Index: {report.totalSheetIndex}</span>
            <span className={report.totalMissingInSheet === 0 && report.totalMissingInLedgerly === 0 ? 'text-emerald-300' : 'text-amber-300'}>
              -{report.totalMissingInSheet} Sheet / -{report.totalMissingInLedgerly} Local
            </span>
          </div>
          {report.rows.length === 0 ? (
            <div className="text-slate-500 py-1 text-center">No dated rows to compare.</div>
          ) : (
            report.rows.map((r) => (
              <div key={r.date} className="border-b border-slate-900 last:border-0 pb-1 space-y-0.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-200 font-semibold">{r.date}</span>
                  <span className={r.matched ? 'text-emerald-400' : 'text-amber-300'}>Exp {r.expectedCount} vs Idx {r.sheetIndexCount} (Rows {r.sheetActualCount})</span>
                </div>
                {r.missingInSheet.length > 0 && <div className="text-[10px] text-rose-300 break-all">Missing in Sheet ({r.missingInSheet.length}): {r.missingInSheet.slice(0, 12).join(', ')}{r.missingInSheet.length > 12 ? '…' : ''}</div>}
                {r.missingInLedgerly.length > 0 && <div className="text-[10px] text-sky-300 break-all">Missing in Ledgerly ({r.missingInLedgerly.length}): {r.missingInLedgerly.slice(0, 12).join(', ')}{r.missingInLedgerly.length > 12 ? '…' : ''}</div>}
              </div>
            ))
          )}
        </div>
      )}
      <div className="space-y-1.5 pt-2 border-t border-slate-800">
        <div className="flex items-center justify-between">
          <div className="inline-flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-200">Sheet Activity ({log.length}/50)</span>
            {failedCount > 0 && <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/50 text-rose-300 font-mono text-[10px] font-semibold">{failedCount} failed</span>}
          </div>
          {log.length > 0 && (
            <button type="button" onClick={() => clearSheetActivityLog()} className="inline-flex items-center gap-1 text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer">
              <Trash2 className="w-3 h-3" /><span>Clear</span>
            </button>
          )}
        </div>
        <div className="max-h-36 overflow-y-auto rounded border border-slate-800 bg-slate-950 divide-y divide-slate-900 font-mono text-[10px]">
          {log.length === 0 ? (
            <div className="p-2 text-center text-slate-500">No Sheet calls recorded in memory yet.</div>
          ) : (
            log.map((item) => (
              <div key={item.id} className="px-2 py-1 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  {item.ok ? <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" /> : <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />}
                  <span className="text-slate-200 font-semibold truncate">{item.action}</span>
                  <span className="text-slate-400 shrink-0">({item.itemCount})</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className={`truncate max-w-[110px] ${item.ok ? 'text-emerald-300' : 'text-rose-300'}`} title={item.statusText}>{item.statusText}</span>
                  <span className="text-slate-500">{item.durationMs}ms</span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
