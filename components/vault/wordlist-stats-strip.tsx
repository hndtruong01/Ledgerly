// components/vault/wordlist-stats-strip.tsx — Compact Wordlist stat strip and post-run "N generated, M saved" bar with "Save to Sheet" queue trigger
'use client'

import { AlertTriangle, CheckCircle2, Info, Loader2, Save } from 'lucide-react'
import type { BatchGeneratorStatus } from '@/components/vault/wordlist-controls-card'
import type { BatchSecretType } from '@/lib/batch-generator-worker'

export interface WordlistStatsStripProps {
  status: BatchGeneratorStatus
  secretType: BatchSecretType
  effectiveEntropyBits: number
  liveCount: number
  attemptsPerValid: number
  totalAttempts: number
  speedPerSec: number
  elapsedMs: number
  resultsCount: number
  ackSavedCount: number
  isSavingToSheet: boolean
  onSaveAllToSheet: () => void
  isContinuousOrDropped: boolean
  droppedCount: number
  autoSaveCapped: boolean
  memoryGuardAlert: string | null
}

export const WordlistStatsStrip = ({
  status, secretType, effectiveEntropyBits, liveCount, attemptsPerValid, totalAttempts,
  speedPerSec, elapsedMs, resultsCount, ackSavedCount, isSavingToSheet, onSaveAllToSheet,
  isContinuousOrDropped, droppedCount, autoSaveCapped, memoryGuardAlert,
}: WordlistStatsStripProps): React.ReactElement => {
  const unitLabel = secretType === 'private-key' ? 'keys/s' : 'seeds/s'
  const generatedTotal = resultsCount > 0 ? resultsCount : liveCount
  const unsavedCount = Math.max(0, resultsCount - ackSavedCount)
  const showPostRunBar = status !== 'Running' && resultsCount > 0

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3 py-2 rounded-md border border-slate-800 bg-slate-950/90 font-mono text-xs tabular-nums">
        <span>Generated: <strong className="text-sky-300">{liveCount.toLocaleString()}</strong></span>
        <span>Speed: <strong className="text-sky-300">{speedPerSec.toLocaleString()} {unitLabel}</strong></span>
        <span>Att/v: <strong className="text-violet-300">{attemptsPerValid > 0 ? attemptsPerValid.toFixed(1) : '—'}</strong> <span className="text-slate-500">({totalAttempts.toLocaleString()})</span></span>
        <span>Elapsed: <strong className="text-amber-300">{(elapsedMs / 1000).toFixed(1)}s</strong></span>
        <span>Entropy: <strong className="text-emerald-300">{effectiveEntropyBits.toFixed(0)}b</strong></span>
        <span>Saved: <strong className="text-emerald-400">{ackSavedCount}</strong></span>
      </div>

      {showPostRunBar && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-md border border-slate-800 bg-slate-950/70 text-xs">
          <div className="inline-flex items-center gap-2 font-mono tabular-nums text-slate-200">
            <CheckCircle2 className={`w-4 h-4 shrink-0 ${unsavedCount === 0 ? 'text-emerald-400' : 'text-sky-400'}`} />
            <span>
              <strong className="text-sky-300">{generatedTotal.toLocaleString()}</strong> generated,{' '}
              <strong className="text-emerald-400">{ackSavedCount.toLocaleString()}</strong> saved
            </span>
          </div>
          <button
            type="button"
            disabled={isSavingToSheet || unsavedCount === 0}
            onClick={onSaveAllToSheet}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-emerald-600/60 bg-emerald-950/50 text-emerald-200 hover:bg-emerald-900/60 disabled:opacity-40 font-medium cursor-pointer"
          >
            {isSavingToSheet ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{isSavingToSheet ? 'Saving to Sheet…' : unsavedCount === 0 ? 'All saved' : 'Save to Sheet'}</span>
          </button>
        </div>
      )}

      {autoSaveCapped && (
        <div className="px-3 py-2 rounded bg-amber-950/60 border border-amber-500/50 text-xs text-amber-200">
          Auto-save paused: Reached run wallet limit.
        </div>
      )}

      {isContinuousOrDropped && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-md border border-sky-500/40 bg-sky-950/25 text-xs text-sky-200">
          <span className="inline-flex items-center gap-2 font-medium"><Info className="w-4 h-4 text-sky-400 shrink-0" /><span>Older results are dropped; Save keeps wallets</span></span>
          <span className="font-mono text-[11px] text-sky-300 tabular-nums">In memory: {resultsCount}{droppedCount > 0 ? ` · Dropped: ${droppedCount.toLocaleString()}` : ''}</span>
        </div>
      )}

      {memoryGuardAlert && (
        <div role="alert" className="flex items-center gap-2 px-3.5 py-2 rounded-md border border-amber-500/50 bg-amber-950/35 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" /><span>{memoryGuardAlert}</span>
        </div>
      )}
    </div>
  )
}
