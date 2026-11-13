// components/vault/wordlist-generate-header.tsx — Compact Wordlist Generate header with status, Sheet queue chip, Auto-save toggle, and ⋯ menu
'use client'

import { useEffect, useRef, useState } from 'react'
import { Database, FileSpreadsheet, MoreHorizontal } from 'lucide-react'
import { CopyLinkButton } from '@/components/ui/url-state-bar'
import { SheetRoutingToggle } from '@/components/vault/sheet-routing-toggle'
import { getFailedSheetActivityCount, subscribeSheetActivity } from '@/lib/sheets/activity-reconcile'
import { getSheetWriteQueueSnapshot, subscribeSheetWriteQueue, type SheetWriteQueueSnapshot } from '@/lib/sheets/write-queue'
import { readSaveResultsToSheet, subscribeSaveResultsToSheet } from '@/lib/storage-backend/routing'

export type WordlistHeaderStatus = 'Idle' | 'Running' | 'Done' | 'Stopped'

export interface WordlistGenerateHeaderProps {
  status: WordlistHeaderStatus
  autoSave: boolean
  onToggleAutoSave: (next: boolean) => void
  shareUrl: string
  recordHistory: boolean
  onToggleRecordHistory: (next: boolean) => void
  ackSavedCount: number
}

const STATUS_STYLES: Record<WordlistHeaderStatus, string> = {
  Idle: 'bg-slate-800/80 text-slate-300 border-slate-700',
  Running: 'bg-sky-950/80 text-sky-300 border-sky-500/60',
  Done: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/60',
  Stopped: 'bg-amber-950/80 text-amber-300 border-amber-500/60',
}

export const WordlistGenerateHeader = ({
  status, autoSave, onToggleAutoSave, shareUrl, recordHistory, onToggleRecordHistory, ackSavedCount,
}: WordlistGenerateHeaderProps): React.ReactElement => {
  const [saveToSheet, setSaveToSheet] = useState<boolean>(true)
  const [sheetFailed, setSheetFailed] = useState<number>(0)
  const [queueSnap, setQueueSnap] = useState<SheetWriteQueueSnapshot>(() => getSheetWriteQueueSnapshot())
  const [storageOpen, setStorageOpen] = useState<boolean>(false)
  const [moreOpen, setMoreOpen] = useState<boolean>(false)
  const storageRef = useRef<HTMLDivElement | null>(null)
  const moreRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setSaveToSheet(readSaveResultsToSheet())
    setSheetFailed(getFailedSheetActivityCount())
    setQueueSnap(getSheetWriteQueueSnapshot())
    const unsubRoute = subscribeSaveResultsToSheet(() => setSaveToSheet(readSaveResultsToSheet()))
    const unsubAct = subscribeSheetActivity(() => setSheetFailed(getFailedSheetActivityCount()))
    const unsubQueue = subscribeSheetWriteQueue(() => setQueueSnap(getSheetWriteQueueSnapshot()))
    return () => { unsubRoute(); unsubAct(); unsubQueue() }
  }, [])

  useEffect(() => {
    if (!storageOpen && !moreOpen) return
    const onOutside = (e: MouseEvent): void => {
      if (storageRef.current && e.target instanceof Node && !storageRef.current.contains(e.target)) setStorageOpen(false)
      if (moreRef.current && e.target instanceof Node && !moreRef.current.contains(e.target)) setMoreOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [storageOpen, moreOpen])

  const isRunning = status === 'Running'
  const hasQueueWork = queueSnap.inFlight || queueSnap.queuedJobs > 0
  const queueLabel = hasQueueWork
    ? `Queue ${queueSnap.processedItems}/${queueSnap.totalItems}${queueSnap.queuedJobs > 0 ? ` (+${queueSnap.queuedJobs})` : ''}`
    : sheetFailed > 0
      ? `Queue · ${sheetFailed} err`
      : ackSavedCount > 0
        ? `Queue · ${ackSavedCount} ack`
        : 'Queue idle'

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
      <div className="min-w-0">
        <h2 className="text-base sm:text-lg font-semibold text-slate-100 truncate">Phrase &amp; Key Batch Generator</h2>
        <p className="text-xs text-slate-400 mt-0.5">Generate verified phrases or raw keys offline across EVM, Bitcoin, Solana, and Tron.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 font-semibold rounded border ${STATUS_STYLES[status]}`}>
          <span className={`w-2 h-2 rounded-full ${isRunning ? 'bg-sky-400 animate-pulse' : status === 'Done' ? 'bg-emerald-400' : status === 'Stopped' ? 'bg-amber-400' : 'bg-slate-400'}`} />
          <span>{status}</span>
        </span>

        <button
          type="button" role="switch" aria-checked={autoSave} disabled={isRunning} onClick={() => onToggleAutoSave(!autoSave)}
          className={`inline-flex items-center gap-2 px-2.5 py-1 rounded border whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${autoSave ? 'border-emerald-600/60 bg-emerald-950/40 text-emerald-200' : 'border-slate-800 bg-slate-950 text-slate-300'}`}
        >
          <span className="font-medium">Auto-save</span>
          <span className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${autoSave ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-400'}`}>
            {autoSave ? 'ON' : 'OFF'}
          </span>
        </button>

        <div ref={storageRef} className="relative">
          <button
            type="button" onClick={() => setStorageOpen((o) => !o)} aria-expanded={storageOpen}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 font-mono rounded border whitespace-nowrap shrink-0 cursor-pointer ${saveToSheet ? 'border-emerald-700/60 bg-emerald-950/30 text-emerald-300' : 'border-slate-700 bg-slate-950 text-slate-300'}`}
          >
            {saveToSheet ? <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Database className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
            <span>{saveToSheet ? 'Sheet' : 'MongoDB'}</span>
            <span className="text-slate-600">·</span>
            <span className={sheetFailed > 0 ? 'text-rose-300 font-semibold' : hasQueueWork ? 'text-amber-300' : 'text-slate-300'}>{queueLabel}</span>
          </button>
          {storageOpen && (
            <div className="absolute right-0 mt-1.5 w-80 z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3 space-y-2.5 text-xs">
              <div className="font-semibold text-slate-100 border-b border-slate-800 pb-1.5">Storage &amp; Sheet Queue</div>
              <SheetRoutingToggle compact />
              <div className="pt-1.5 border-t border-slate-800 flex items-center justify-between font-mono text-[11px] text-slate-400">
                <span>Pending batches: <strong className="text-slate-200">{queueSnap.queuedJobs}</strong></span>
                <span>Ack saved: <strong className="text-emerald-300">{ackSavedCount}</strong></span>
              </div>
            </div>
          )}
        </div>

        <div ref={moreRef} className="relative">
          <button
            type="button" onClick={() => setMoreOpen((o) => !o)} aria-label="Wordlist tools and sharing menu" aria-expanded={moreOpen}
            className="inline-flex items-center justify-center w-8 h-7 rounded border border-slate-800 bg-slate-950 text-slate-300 hover:text-white hover:bg-slate-900 cursor-pointer"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
          {moreOpen && (
            <div className="absolute right-0 mt-1.5 w-80 z-40 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl p-3 space-y-3 text-xs">
              <div className="font-semibold text-slate-200 border-b border-slate-800 pb-1.5">Share Link &amp; History</div>
              <CopyLinkButton shareUrl={shareUrl} label="Copy link" showAutostartCopy />
              <label className="flex items-center justify-between pt-2 border-t border-slate-800 text-slate-300 cursor-pointer">
                <span>Save runs to history</span>
                <input
                  type="checkbox" checked={recordHistory} onChange={(e) => onToggleRecordHistory(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950 text-sky-400 cursor-pointer"
                />
              </label>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
