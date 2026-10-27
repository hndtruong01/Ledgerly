// components/vault/entropy-loss-guard-card.tsx — Entropy loss meter, guard rejection breakdown, and RNG fault alarm
'use client'

import { AlertTriangle, CheckCircle, Info, ShieldAlert, ShieldCheck } from 'lucide-react'
import type { GuardMetrics } from '@/lib/guards/types'

interface EntropyLossGuardCardProps {
  metrics: GuardMetrics
  onDismissFault?: () => void
  allowRepeatedWords?: boolean
  onToggleAllowRepeatedWords?: (val: boolean) => void
}

export const EntropyLossGuardCard = ({
  metrics,
  onDismissFault,
  allowRepeatedWords = false,
  onToggleAllowRepeatedWords,
}: EntropyLossGuardCardProps): React.ReactElement => {
  const isLossWarning = metrics.entropyLossBits > 1.0
  const isLossBlocked = metrics.entropyLossBits > 8.0

  return (
    <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 space-y-3">
      {/* RNG Fault Alarm */}
      {metrics.lastRngFault && (
        <div className="rounded-lg border border-rose-500/50 bg-rose-500/15 p-3 flex items-start justify-between gap-3 animate-pulse">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-xs font-bold text-rose-200 uppercase tracking-wide">
                Possible RNG Fault Detected (Run Paused)
              </h4>
              <p className="text-xs text-rose-300/90 mt-0.5">
                {metrics.lastRngFault}. Execution paused to prevent generating structurally flawed or predictable keys.
              </p>
            </div>
          </div>
          {onDismissFault && (
            <button
              type="button"
              onClick={onDismissFault}
              className="text-[11px] font-semibold text-rose-300 hover:text-rose-100 bg-rose-900/40 hover:bg-rose-900/60 px-2 py-1 rounded cursor-pointer"
            >
              Acknowledge
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-2.5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <h3 className="text-xs font-semibold text-slate-200">
            Post-Generation Entropy Guards &amp; Loss Meter
          </h3>
        </div>

        {onToggleAllowRepeatedWords && (
          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={!allowRepeatedWords}
              onChange={(e) => onToggleAllowRepeatedWords(!e.target.checked)}
              className="rounded border-slate-700 text-sky-500 focus:ring-0 cursor-pointer"
            />
            <span>Filter repeated words (Default ON)</span>
          </label>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-2.5">
          <span className="text-slate-400 block text-[11px]">Candidates Evaluated</span>
          <span className="font-mono text-sm font-semibold text-slate-200">
            {metrics.generated.toLocaleString()}
          </span>
        </div>

        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-2.5">
          <span className="text-slate-400 block text-[11px]">Acceptance Rate</span>
          <span className="font-mono text-sm font-semibold text-emerald-400">
            {(metrics.acceptRate * 100).toFixed(2)}%
          </span>
        </div>

        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-2.5">
          <span className="text-slate-400 block text-[11px]">Rejections</span>
          <span className="font-mono text-sm font-semibold text-amber-400">
            {metrics.rejected.toLocaleString()}
          </span>
        </div>

        <div
          className={`border rounded-lg p-2.5 transition-colors ${
            isLossBlocked
              ? 'bg-rose-950/40 border-rose-500/50 text-rose-300'
              : isLossWarning
              ? 'bg-amber-950/30 border-amber-500/40 text-amber-300'
              : 'bg-slate-950/60 border-slate-800/80 text-sky-300'
          }`}
        >
          <span className="text-slate-400 block text-[11px]">Entropy Loss</span>
          <div className="flex items-center gap-1.5 font-mono text-sm font-bold">
            <span>{metrics.entropyLossBits.toFixed(3)} bits</span>
            {isLossWarning && <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
          </div>
        </div>
      </div>

      {isLossBlocked ? (
        <div className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/30 px-3 py-1.5 rounded-md flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>Security Alert: Entropy loss exceeds 8 bits. Generator execution is blocked.</span>
        </div>
      ) : isLossWarning ? (
        <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-1.5 rounded-md flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5 shrink-0" />
          <span>Warning: Entropy loss &gt; 1 bit due to custom filtering constraints.</span>
        </div>
      ) : null}
    </div>
  )
}
