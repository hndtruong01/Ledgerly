// components/vault/vanity-benchmark-panel.tsx — Per-stage 1-worker Diagnostics Benchmark panel for both Raw Key (Batched Affine 256) and Seed Mode (BIP-39/BIP-44) pipelines
'use client'

import { useState } from 'react'
import { Activity, ChevronDown, ChevronUp, Cpu, KeyRound, Play, Sprout } from 'lucide-react'
import type { ActiveWorkerPattern } from '@/lib/vanity'
import type { VanitySeedScanMode } from '@/lib/vanity-seed-core'
import { VANITY_DEFAULT_SEED_WORD_COUNT, VANITY_SEED_WORD_COUNTS, type VanitySeedWordCount } from '@/lib/vanity-seed-words'
import { INITIAL_SEED_STAGE_REPORT, runSeedStageBenchmarkAsync, type VanitySeedStageBenchmarkReport } from '@/lib/vanity-seed-stage-bench'
import { runStageBenchmarkSync, type VanityStageBenchmarkReport } from '@/lib/vanity-stage-bench'

interface VanityBenchmarkPanelProps {
  patterns: ActiveWorkerPattern[]
  seedScanMode?: VanitySeedScanMode
  seedWordCount?: VanitySeedWordCount
  disabled?: boolean
}

const INITIAL_RAW_REPORT: VanityStageBenchmarkReport = {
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

export const VanityBenchmarkPanel = ({ patterns, seedScanMode = 'fast', seedWordCount = VANITY_DEFAULT_SEED_WORD_COUNT, disabled = false }: VanityBenchmarkPanelProps): React.ReactElement => {
  const [expanded, setExpanded] = useState<boolean>(true)
  const [runningRaw, setRunningRaw] = useState<boolean>(false)
  const [runningSeed, setRunningSeed] = useState<boolean>(false)
  const [scanMode, setScanMode] = useState<VanitySeedScanMode>(seedScanMode)
  const [wordCount, setWordCount] = useState<VanitySeedWordCount>(seedWordCount)
  const [rawReport, setRawReport] = useState<VanityStageBenchmarkReport>(INITIAL_RAW_REPORT)
  const [seedReport, setSeedReport] = useState<VanitySeedStageBenchmarkReport>(INITIAL_SEED_STAGE_REPORT)

  const handleRunRawStageBenchmark = (): void => {
    if (runningRaw || disabled) return
    setRunningRaw(true)
    window.setTimeout(() => {
      try { setRawReport(runStageBenchmarkSync(5000, patterns)) } finally { setRunningRaw(false) }
    }, 30)
  }

  const handleRunSeedStageBenchmark = async (): Promise<void> => {
    if (runningSeed || disabled) return
    setRunningSeed(true)
    try { setSeedReport(await runSeedStageBenchmarkAsync(2500, scanMode, patterns, wordCount)) } finally { setRunningSeed(false) }
  }

  return (
    <section className="border border-slate-800 bg-slate-900/60 rounded-lg p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Cpu className="w-4 h-4 text-sky-400 shrink-0" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Diagnostics Stage Benchmark (Raw Key &amp; Seed 12/24-Word Pipelines)
          </h3>
        </div>
        <button type="button" onClick={() => setExpanded((p) => !p)} className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 cursor-pointer" aria-label="Toggle benchmark detail panel">
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {expanded && (
        <div className="space-y-4 pt-2 border-t border-slate-800/80 text-xs font-mono tabular-nums">
          <div className="space-y-2.5 p-3 rounded-lg bg-slate-950/70 border border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <Sprout className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                <span className="font-sans font-semibold text-slate-100">Seed Mode Pipeline Stages (1 Worker)</span>
                <span className="px-2 py-0.5 text-[11px] rounded bg-violet-950/60 border border-violet-800/60 text-violet-300">{seedReport.seedsPerSecond.toLocaleString()} seeds/s</span>
                <span className="px-2 py-0.5 text-[11px] rounded bg-sky-950/60 border border-sky-800/60 text-sky-300">{seedReport.addressesPerSecond.toLocaleString()} addresses/s</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {VANITY_SEED_WORD_COUNTS.map((wc) => (
                  <button key={wc} type="button" onClick={() => setWordCount(wc)} className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 text-[11px] rounded border cursor-pointer ${wordCount === wc ? 'bg-sky-400 text-slate-950 font-semibold border-sky-300' : 'bg-slate-900 text-slate-300 border-slate-800'}`}>{wc}w</button>
                ))}
                {(['main', 'fast', 'wide'] satisfies readonly VanitySeedScanMode[]).map((m) => (
                  <button key={m} type="button" onClick={() => setScanMode(m)} className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 text-[11px] rounded border cursor-pointer ${scanMode === m ? 'bg-violet-500 text-slate-950 font-semibold border-violet-400' : 'bg-slate-900 text-slate-300 border-slate-800'}`}>
                    {m === 'main' ? 'Main (0)' : m === 'fast' ? 'Fast (0–19)' : 'Wide (0–99)'}
                  </button>
                ))}
                <button type="button" disabled={runningSeed || disabled} onClick={() => void handleRunSeedStageBenchmark()} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-semibold rounded bg-violet-400 text-slate-950 hover:bg-violet-300 disabled:opacity-40 cursor-pointer">
                  <Play className="w-3 h-3" />
                  <span>{runningSeed ? 'Measuring Seed…' : 'Benchmark Seed Stages'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-slate-300">
              <div className="p-2 rounded bg-slate-900/80 border border-slate-800 min-w-0"><div className="text-[10px] uppercase text-slate-500">WebCrypto Speed</div><div className="text-sm font-semibold text-violet-300">{seedReport.seedsPerSecond.toLocaleString()} seeds/s</div></div>
              <div className="p-2 rounded bg-slate-900/80 border border-slate-800 min-w-0"><div className="text-[10px] uppercase text-slate-500">Address Rate</div><div className="text-sm font-semibold text-sky-400">{seedReport.addressesPerSecond.toLocaleString()} addr/s</div></div>
              <div className="p-2 rounded bg-slate-900/80 border border-slate-800 min-w-0"><div className="text-[10px] uppercase text-slate-500">Pure-JS Fallback</div><div className="text-sm font-semibold text-amber-300">{seedReport.pureJsSeedsPerSecond.toLocaleString()} seeds/s</div></div>
              <div className="p-2 rounded bg-slate-900/80 border border-slate-800 min-w-0"><div className="text-[10px] uppercase text-slate-500">Sampled Total</div><div className="text-sm font-semibold text-slate-100 break-words">{seedReport.seeds.toLocaleString()} seeds / {seedReport.addresses.toLocaleString()} addr</div></div>
            </div>

            <div className="space-y-1.5">
              {seedReport.stages.map((st, idx) => (
                <div key={st.id} className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-slate-300">
                    <span className="inline-flex items-center gap-1.5"><Activity className="w-3 h-3 text-violet-400 shrink-0" /><span>{idx + 1}. {st.label}</span></span>
                    <span className="text-slate-400 break-words"><strong className="text-slate-100">{st.percent.toFixed(1)}%</strong> · {st.usPerSeed.toFixed(1)} µs/seed · {st.usPerAddress.toFixed(1)} µs/addr ({st.totalMs.toFixed(1)} ms)</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
                    <div className="h-full bg-violet-400 transition-all duration-200" style={{ width: `${Math.min(100, Math.max(1, st.percent))}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 p-3 rounded-lg bg-slate-950/70 border border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <KeyRound className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className="font-sans font-semibold text-slate-100">Raw Key Pipeline Stages (Batched Affine 256)</span>
                <span className="px-2 py-0.5 text-[11px] rounded bg-sky-950/60 border border-sky-800/60 text-sky-300">{rawReport.attemptsPerSecond.toLocaleString()} addr/s</span>
              </div>
              <button type="button" disabled={runningRaw || disabled} onClick={handleRunRawStageBenchmark} className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-xs font-semibold rounded bg-sky-400 text-slate-950 hover:bg-sky-300 disabled:opacity-40 cursor-pointer">
                <Play className="w-3 h-3" />
                <span>{runningRaw ? 'Measuring 5s…' : 'Run 5s Raw Stages'}</span>
              </button>
            </div>
            <div className="space-y-1.5">
              {rawReport.stages.map((st, idx) => (
                <div key={st.id} className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-slate-300">
                    <span>{idx + 1}. {st.label}</span>
                    <span className="text-slate-400 break-words"><strong className="text-slate-100">{st.percent.toFixed(2)}%</strong> · {st.usPerAttempt.toFixed(3)} µs/addr ({st.totalMs.toFixed(1)} ms)</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
                    <div className="h-full bg-sky-400 transition-all duration-200" style={{ width: `${Math.min(100, Math.max(1, st.percent))}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
