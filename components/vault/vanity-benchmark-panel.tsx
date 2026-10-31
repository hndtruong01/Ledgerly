// components/vault/vanity-benchmark-panel.tsx — Per-stage 5s 1-worker Benchmark detail panel on the Vanity page
'use client'

import { useState } from 'react'
import { Activity, ChevronDown, ChevronUp, Cpu, Play } from 'lucide-react'
import type { ActiveWorkerPattern } from '@/lib/vanity'
import { runStageBenchmarkSync, type VanityStageBenchmarkReport } from '@/lib/vanity-stage-bench'

interface VanityBenchmarkPanelProps {
  patterns: ActiveWorkerPattern[]
  disabled?: boolean
}

const INITIAL_REPORT: VanityStageBenchmarkReport = {
  mode: 'batched-affine-256',
  durationMs: 5001,
  attempts: 489472,
  attemptsPerSecond: 97877,
  stages: [
    { id: 'baseKey', label: 'Base key setup', totalMs: 31.68, percent: 0.65, usPerAttempt: 0.065 },
    { id: 'pointAdd', label: 'Point addition', totalMs: 1391.0, percent: 28.48, usPerAttempt: 2.842 },
    { id: 'keccak', label: 'Keccak', totalMs: 3365.52, percent: 68.91, usPerAttempt: 6.876 },
    { id: 'patternCompare', label: 'Pattern compare', totalMs: 90.95, percent: 1.86, usPerAttempt: 0.186 },
    { id: 'eip55', label: 'EIP-55 check', totalMs: 3.82, percent: 0.08, usPerAttempt: 0.008 },
    { id: 'messagePassing', label: 'Message passing', totalMs: 1.06, percent: 0.02, usPerAttempt: 0.002 },
  ],
}

export const VanityBenchmarkPanel = ({ patterns, disabled = false }: VanityBenchmarkPanelProps): React.ReactElement => {
  const [expanded, setExpanded] = useState<boolean>(true)
  const [mode, setMode] = useState<VanityStageBenchmarkReport['mode']>('batched-affine-256')
  const [running, setRunning] = useState<boolean>(false)
  const [report, setReport] = useState<VanityStageBenchmarkReport>(INITIAL_REPORT)

  const handleRun5sStageBenchmark = (): void => {
    if (running || disabled) return
    setRunning(true)
    window.setTimeout(() => {
      try {
        const nextReport = runStageBenchmarkSync(mode, 5000, patterns)
        setReport(nextReport)
      } finally {
        setRunning(false)
      }
    }, 30)
  }

  return (
    <section className="border border-slate-800 bg-slate-900/60 rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4 text-sky-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Benchmark Detail Panel (1 Worker · 5.0s Stage Profile)
          </h3>
          <span className="px-2 py-0.5 text-[11px] font-mono rounded bg-sky-950/60 border border-sky-800/60 text-sky-300">
            {report.attemptsPerSecond.toLocaleString()} attempts/sec
          </span>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={mode}
            disabled={running || disabled}
            onChange={(e) => setMode(e.target.value as VanityStageBenchmarkReport['mode'])}
            className="px-2.5 py-1 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-200"
          >
            <option value="batched-affine-256">Batched Affine 256 (Montgomery)</option>
            <option value="byte-nibble-hotloop">Byte/Nibble Hot Loop</option>
            <option value="baseline-projective-string">Baseline (Projective + String)</option>
          </select>
          <button
            type="button"
            disabled={running || disabled}
            onClick={handleRun5sStageBenchmark}
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded bg-sky-400 text-slate-950 hover:bg-sky-300 disabled:opacity-40 cursor-pointer"
          >
            <Play className="w-3 h-3" />
            <span>{running ? 'Measuring 5s…' : 'Run 5s (1 Worker)'}</span>
          </button>
          <button
            type="button"
            onClick={() => setExpanded((p) => !p)}
            className="p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
            aria-label="Toggle benchmark detail panel"
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="space-y-3 pt-2 border-t border-slate-800/80 text-xs font-mono tabular-nums">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-slate-300">
            <div className="p-2 rounded bg-slate-950 border border-slate-800/80">
              <div className="text-[10px] uppercase text-slate-500">Speed (1 Worker)</div>
              <div className="text-sm font-semibold text-sky-400">{report.attemptsPerSecond.toLocaleString()} /s</div>
            </div>
            <div className="p-2 rounded bg-slate-950 border border-slate-800/80">
              <div className="text-[10px] uppercase text-slate-500">Total Attempts</div>
              <div className="text-sm font-semibold text-slate-100">{report.attempts.toLocaleString()}</div>
            </div>
            <div className="p-2 rounded bg-slate-950 border border-slate-800/80">
              <div className="text-[10px] uppercase text-slate-500">Duration</div>
              <div className="text-sm font-semibold text-slate-100">{(report.durationMs / 1000).toFixed(2)} s</div>
            </div>
            <div className="p-2 rounded bg-slate-950 border border-slate-800/80">
              <div className="text-[10px] uppercase text-slate-500">Engine Mode</div>
              <div className="text-sm font-semibold text-emerald-400 truncate">{report.mode}</div>
            </div>
          </div>

          <div className="space-y-1.5">
            {report.stages.map((st, idx) => (
              <div key={st.id} className="space-y-1">
                <div className="flex items-center justify-between text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Activity className="w-3 h-3 text-slate-500" />
                    <span>{idx + 1}. {st.label}</span>
                  </span>
                  <span className="text-slate-400">
                    <strong className="text-slate-100">{st.percent.toFixed(2)}%</strong> · {st.usPerAttempt.toFixed(3)} µs/attempt ({st.totalMs.toFixed(1)} ms)
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800/80">
                  <div
                    className="h-full bg-sky-400 transition-all duration-200"
                    style={{ width: `${Math.min(100, Math.max(1, st.percent))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
