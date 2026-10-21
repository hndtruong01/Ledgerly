// components/vault/recovery-status-bar.tsx — Live checksum indicator, combination counter with time estimate, and >2 missing warning
'use client'

import { AlertTriangle, Calculator, CheckCircle2, Clock, ShieldAlert, XCircle } from 'lucide-react'
import type { RecoveryGridMetrics, RecoverySearchMode } from '@/lib/recovery-helpers'

interface RecoveryStatusBarProps {
  metrics: RecoveryGridMetrics
  mode: RecoverySearchMode
  wrongWordPosition: number
}

export const RecoveryStatusBar = ({
  metrics,
  mode,
  wrongWordPosition,
}: RecoveryStatusBarProps): React.ReactElement => {
  const {
    missingCount,
    invalidCells,
    checksumState,
    phraseCombinations,
    indexCount,
    totalCombinations,
    estimatedValidChecksums,
    formattedTimeEstimate,
    exceedsMissingCap,
  } = metrics

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-md border border-slate-800 bg-slate-950/80">
        <div className="flex flex-wrap items-center gap-2">
          {checksumState === 'valid' && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono font-medium bg-emerald-950/50 border border-emerald-700/70 text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>Checksum Valid</span>
            </span>
          )}
          {checksumState === 'invalid' && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono font-medium bg-rose-950/50 border border-rose-700/70 text-rose-300">
              <XCircle className="w-3.5 h-3.5 text-rose-400" />
              <span>Checksum Invalid</span>
            </span>
          )}
          {checksumState === 'invalid-words' && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono font-medium bg-rose-950/60 border border-rose-600/80 text-rose-200">
              <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
              <span>{invalidCells.length} Non-BIP39 Word(s)</span>
            </span>
          )}
          {checksumState === 'incomplete' && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono font-medium bg-amber-950/40 border border-amber-700/60 text-amber-300">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              <span>Checksum Pending ({missingCount} missing)</span>
            </span>
          )}

          <span className="text-xs font-mono text-slate-400">
            {mode === 'missing'
              ? `${missingCount} missing (${missingCount <= 2 ? 'supported' : 'max 2 supported'})`
              : mode === 'wrong-word'
                ? `Testing word #${wrongWordPosition + 1}`
                : 'Testing adjacent swaps'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
          <div
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-900 border border-slate-800 text-slate-200"
            title="Checksum prefilter skips invalid mnemonics before secp256k1 derivation"
          >
            <Calculator className="w-3.5 h-3.5 text-sky-400" />
            <span>
              {phraseCombinations.toLocaleString()} phrases (~{estimatedValidChecksums.toLocaleString()} valid checksums × {indexCount} idx = {totalCombinations.toLocaleString()} checks)
            </span>
          </div>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-sky-950/40 border border-sky-800/70 text-sky-300">
            <Clock className="w-3.5 h-3.5 text-sky-400" />
            <span>Est. {formattedTimeEstimate}</span>
          </div>
        </div>
      </div>

      {exceedsMissingCap && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-md border border-rose-700/80 bg-rose-950/30 text-xs text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-rose-300">
              Too many missing words ({missingCount} missing — maximum 2 supported)
            </p>
            <p className="text-rose-200/80">
              Searching {missingCount} missing positions requires {phraseCombinations.toLocaleString()} phrase combinations (estimated {formattedTimeEstimate}). Fill in known words so at most 2 cells are marked with &quot;?&quot;.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
