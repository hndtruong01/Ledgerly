// components/vault/sheet-self-test-panel.tsx — 9-step Sheet self-test runner inside the Storage popover with per-step PASS/FAIL timings
'use client'

import { useState } from 'react'
import { CheckCircle2, FlaskConical, Loader2, XCircle } from 'lucide-react'
import { runSheetSelfTest, type SheetSelfTestReport, type SheetSelfTestStepResult } from '@/lib/sheets/self-test'

export const SheetSelfTestPanel = (): React.ReactElement => {
  const [running, setRunning] = useState<boolean>(false)
  const [steps, setSteps] = useState<SheetSelfTestStepResult[]>([])
  const [report, setReport] = useState<SheetSelfTestReport | null>(null)
  const [expanded, setExpanded] = useState<boolean>(false)

  const handleRun = async (): Promise<void> => {
    if (running) return
    setRunning(true)
    setExpanded(true)
    setSteps([])
    setReport(null)
    try {
      const result = await runSheetSelfTest((liveSteps) => setSteps([...liveSteps]))
      setReport(result)
      setSteps(result.steps)
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="pt-2 border-t border-slate-800 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          disabled={running}
          onClick={() => void handleRun()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-violet-500/40 bg-violet-950/30 text-violet-200 hover:bg-violet-900/40 disabled:opacity-50 font-mono text-[11px] cursor-pointer"
        >
          {running ? <Loader2 className="w-3 h-3 animate-spin" /> : <FlaskConical className="w-3 h-3" />}
          <span>{running ? 'Running self-test…' : 'Sheet self-test'}</span>
        </button>

        {report && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className={`font-mono text-[11px] cursor-pointer ${report.ok ? 'text-emerald-300' : 'text-rose-300'}`}
          >
            {report.ok ? `PASS (${report.totalDurationMs}ms)` : `FAIL (${report.totalDurationMs}ms)`}
          </button>
        )}
      </div>

      {expanded && steps.length > 0 && (
        <div className="rounded border border-slate-800 bg-slate-950/80 p-2 space-y-1 max-h-48 overflow-y-auto font-mono text-[10px]">
          {report && (
            <div className="text-[10px] text-slate-500 pb-1 border-b border-slate-800/80 truncate" title={report.testAddress}>
              Synthetic target: {report.testAddress}
            </div>
          )}
          {steps.map((step) => (
            <div key={step.step} className="space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 min-w-0 text-slate-200">
                  {step.status === 'PASS' ? (
                    <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                  ) : (
                    <XCircle className="w-3 h-3 text-rose-400 shrink-0" />
                  )}
                  <span className="truncate">
                    {step.step}. {step.label}
                  </span>
                </span>
                <span className={`shrink-0 ${step.status === 'PASS' ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {step.status} {step.durationMs}ms
                </span>
              </div>
              {step.error && <p className="pl-4 text-rose-400 break-words">{step.error}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
