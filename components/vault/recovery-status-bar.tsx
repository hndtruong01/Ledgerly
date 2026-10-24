// components/vault/recovery-status-bar.tsx — Combination estimate (raw candidates & expected derivations), measured performance, and benchmark ETA
'use client'

import { Activity, AlertTriangle, Calculator, CheckCircle2, Clock, Gauge, ShieldAlert, XCircle } from 'lucide-react'
import type { RecoveryBenchmarkResult } from '@/lib/recovery-benchmark'
import type { RecoveryGridMetrics, RecoveryProgressResult, RecoverySearchMode } from '@/lib/recovery-helpers'

interface RecoveryStatusBarProps {
  metrics: RecoveryGridMetrics
  mode: RecoverySearchMode
  wrongWordPosition: number
  benchmark: RecoveryBenchmarkResult | null
  progressData: RecoveryProgressResult | null
  isBenchmarking: boolean
}

const formatLargeCount = (n: number): string =>
  n > 1e12 ? n.toExponential(2) : n.toLocaleString()

export const RecoveryStatusBar = ({
  metrics,
  mode,
  wrongWordPosition,
  benchmark,
  progressData,
  isBenchmarking,
}: RecoveryStatusBarProps): React.ReactElement => {
  const {
    missingCount,
    invalidCells,
    checksumState,
    rawCandidates,
    presetCount,
    indexCount,
    estimatedValidChecksums,
    expectedDerivations,
    expectedChecksumPassRatePercent,
    formattedTimeEstimate,
    isBenchmarkEta,
    exceedsMissingCap,
    exceedsCombinationsCap,
    poolWordCount,
    isPoolCountValid,
  } = metrics

  const measuredCandPerSec = progressData?.ratePerSec ?? benchmark?.candidatesPerSec ?? null
  const measuredDerivPerSec = progressData?.derivationsPerSec ?? benchmark?.derivationsPerSec ?? null
  const measuredPassRate =
    progressData && progressData.tested > 0
      ? progressData.checksumPassRatePercent
      : benchmark?.checksumPassRatePercent ?? null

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
              <span>
                {mode === 'word-pool' ? `Word Pool (${poolWordCount}/12–16 words)` : `Checksum Pending (${missingCount} missing)`}
              </span>
            </span>
          )}

          <span className="text-xs font-mono text-slate-400">
            {mode === 'missing'
              ? `${missingCount} missing (${missingCount <= 2 ? 'max 2 supported' : 'exceeds 2-word limit'})`
              : mode === 'wrong-word'
                ? `Testing word #${wrongWordPosition + 1}`
                : mode === 'word-pool'
                  ? isPoolCountValid ? 'Ordered pool arrangements (idx 0–5)' : 'Enter 12 to 16 known words'
                  : 'Testing adjacent swaps'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono tabular-nums">
          <div
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-900 border border-slate-800 text-slate-200"
            title="Raw candidate phrases checked against BIP-39 SHA-256 checksum vs. expected full secp256k1 derivations across selected path presets and index range"
          >
            <Calculator className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>
              <strong>{formatLargeCount(rawCandidates)}</strong> raw candidates ·{' '}
              <strong>~{formatLargeCount(expectedDerivations)}</strong> expected derivations ({formatLargeCount(estimatedValidChecksums)} valid × {presetCount} path{presetCount > 1 ? 's' : ''} × {indexCount} idx)
            </span>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border ${
              isBenchmarkEta
                ? 'bg-emerald-950/50 border-emerald-700/70 text-emerald-300'
                : 'bg-sky-950/40 border-sky-800/70 text-sky-300'
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isBenchmarkEta ? 'Benchmark ETA: ' : 'Est. ETA: '}
              <strong>{formattedTimeEstimate}</strong>
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 rounded-md border border-slate-800/90 bg-slate-950/60 text-xs font-mono tabular-nums">
        <div className="flex items-center justify-between sm:justify-start gap-2 px-2.5 py-1.5 rounded bg-slate-900/80 border border-slate-800/80">
          <span className="inline-flex items-center gap-1.5 text-slate-400">
            <Gauge className="w-3.5 h-3.5 text-sky-400" />
            <span>Candidates / sec:</span>
          </span>
          <strong className="text-sky-300">
            {isBenchmarking ? 'Measuring…' : measuredCandPerSec !== null ? `${measuredCandPerSec.toLocaleString()} /s` : 'Run 3s benchmark'}
          </strong>
        </div>

        <div className="flex items-center justify-between sm:justify-start gap-2 px-2.5 py-1.5 rounded bg-slate-900/80 border border-slate-800/80">
          <span className="inline-flex items-center gap-1.5 text-slate-400">
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            <span>Full derivations / sec:</span>
          </span>
          <strong className="text-emerald-300">
            {isBenchmarking ? 'Measuring…' : measuredDerivPerSec !== null ? `${measuredDerivPerSec.toLocaleString()} /s` : 'Run 3s benchmark'}
          </strong>
        </div>

        <div className="flex items-center justify-between sm:justify-start gap-2 px-2.5 py-1.5 rounded bg-slate-900/80 border border-slate-800/80">
          <span className="text-slate-400">Checksum pass rate:</span>
          <strong className="text-violet-300">
            {isBenchmarking
              ? 'Measuring…'
              : measuredPassRate !== null
                ? `${measuredPassRate.toFixed(2)}% (measured)`
                : `~${expectedChecksumPassRatePercent.toFixed(2)}% (expected)`}
          </strong>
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
              Searching {missingCount} missing positions requires {formatLargeCount(rawCandidates)} raw candidates ({formatLargeCount(expectedDerivations)} expected derivations, ETA {formattedTimeEstimate}). Fill in known words so at most 2 cells are marked with &quot;?&quot;.
            </p>
          </div>
        </div>
      )}

      {exceedsCombinationsCap && (
        <div role="alert" className="flex items-start gap-2.5 p-3.5 rounded-md border border-rose-700/80 bg-rose-950/40 text-xs text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-rose-300">
              Refused: Combination count ({formatLargeCount(rawCandidates)}) exceeds the 10<sup>11</sup> safety limit
            </p>
            <p className="text-rose-200/80">
              Please narrow the word pool or switch to Missing Words (max 2) / Wrong Word mode.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
