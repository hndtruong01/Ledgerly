// components/vault/partial-key-recovery-resume-strip.tsx — Exact sequential Next Start Index strip with expandable per-shard offset drawer
'use client'

import React, { useState } from 'react'
import { ChevronDown, ChevronUp, Play, RotateCcw, X } from 'lucide-react'
import { computeBigIntPercent, type RecoveryHistoryRecord } from '@/lib/partial-key-recovery'

export interface PartialKeyRecoveryResumeStripProps {
  readonly record: RecoveryHistoryRecord
  readonly awaitsTemplatePaste: boolean
  readonly templateSignatureMatches: boolean
  readonly disabled: boolean
  readonly onResumeNext: (record: RecoveryHistoryRecord) => void
  readonly onRestartZero: (record: RecoveryHistoryRecord) => void
  readonly onClearCheckpoint: (recordId: string) => void
}

export const PartialKeyRecoveryResumeStrip = ({
  record,
  awaitsTemplatePaste,
  templateSignatureMatches,
  disabled,
  onResumeNext,
  onRestartZero,
  onClearCheckpoint,
}: PartialKeyRecoveryResumeStripProps): React.ReactElement => {
  const [expanded, setExpanded] = useState<boolean>(false)
  const completed = BigInt(record.evaluatedCount || '0')
  const total = BigInt(record.totalCombinations || '1')
  const percent = computeBigIntPercent(completed, total)
  const canResume = templateSignatureMatches && !disabled && record.overallNextStartIndex !== null

  return (
    <section
      aria-label="Sequential resume checkpoint"
      className="rounded-lg border border-emerald-500/40 bg-slate-900/60 p-3 space-y-2.5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums">
            <span className="font-semibold text-emerald-300">Next Start Index</span>
            <span className="text-slate-100 font-semibold break-all">
              {record.overallNextStartIndex ?? 'Complete'}
            </span>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span className="text-slate-300">{percent.toFixed(1)}% done</span>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span className="text-slate-400">
              locked to {record.workerCount} {record.workerCount === 1 ? 'shard' : 'shards'}
            </span>
          </div>
          <p className="text-[11px] font-mono text-slate-400 truncate">
            {record.maskedPreview}
          </p>
          {awaitsTemplatePaste && !templateSignatureMatches && (
            <p role="status" className="text-[11px] font-mono text-amber-300">
              Template not saved on this device. Paste the matching 64-hex template above to unlock exact offsets (signature {record.templateSignature.slice(0, 8)}…).
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!canResume}
            onClick={() => onResumeNext(record)}
            className="min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md cursor-pointer whitespace-nowrap transition-colors"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Resume Next</span>
          </button>
          <button
            type="button"
            disabled={disabled || !templateSignatureMatches}
            onClick={() => onRestartZero(record)}
            className="min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-200 bg-slate-950 border border-slate-700 hover:border-slate-500 disabled:opacity-40 rounded-md cursor-pointer whitespace-nowrap transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restart from 0</span>
          </button>
          <button
            type="button"
            onClick={() => onClearCheckpoint(record.id)}
            className="min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-400 hover:text-slate-200 bg-slate-950 border border-slate-800 hover:border-slate-600 rounded-md cursor-pointer whitespace-nowrap transition-colors"
            title="Clear Checkpoint"
          >
            <X className="w-3.5 h-3.5" />
            <span>Clear Checkpoint</span>
          </button>
        </div>
      </div>

      {record.shardRanges.length > 0 && (
        <div className="border-t border-slate-800/80 pt-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="min-h-[32px] inline-flex items-center gap-1.5 text-[11px] font-mono text-sky-300 hover:text-sky-200 cursor-pointer"
          >
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{expanded ? 'Hide per-shard offsets' : `Inspect ${record.shardRanges.length} shard offsets`}</span>
          </button>

          {expanded && (
            <div className="mt-2 max-h-44 overflow-y-auto divide-y divide-slate-800/70 border-t border-slate-800/70 text-[11px] font-mono tabular-nums">
              {record.shardRanges.map((sh) => (
                <div
                  key={sh.shardIndex}
                  className="grid grid-cols-1 sm:grid-cols-4 gap-1 py-1.5 text-slate-300"
                >
                  <span className={sh.isComplete ? 'text-emerald-400 font-semibold' : 'text-sky-300 font-semibold'}>
                    Shard #{sh.shardIndex + 1} · {sh.isComplete ? 'Complete' : 'Active'}
                  </span>
                  <span className="text-slate-400 truncate">
                    [{sh.startIndex} … {sh.endIndex})
                  </span>
                  <span className="text-slate-100 truncate">
                    Next {sh.nextStartIndex}
                  </span>
                  <span className="text-slate-400 sm:text-right truncate">
                    {sh.remaining} left
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
