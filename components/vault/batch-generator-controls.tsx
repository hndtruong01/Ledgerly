// components/vault/batch-generator-controls.tsx — Two-row responsive grid controls for batch mnemonic generation
'use client'

import { Play, Square } from 'lucide-react'
import type { BatchThrottle } from '@/lib/batch-generator-worker'
import type { MnemonicWordCount } from '@/types/wallet'

export type BatchGeneratorStatus = 'Idle' | 'Running' | 'Done' | 'Stopped'

interface BatchGeneratorControlsProps {
  wordCount: MnemonicWordCount
  setWordCount: (wc: MnemonicWordCount) => void
  runMode: 'quantity' | 'duration'
  setRunMode: (m: 'quantity' | 'duration') => void
  targetQuantity: number
  setTargetQuantity: (q: number) => void
  targetDuration: number
  setTargetDuration: (d: number) => void
  throttle: BatchThrottle
  setThrottle: (t: BatchThrottle) => void
  autoSave: boolean
  setAutoSave: (s: boolean) => void
  labelPrefix: string
  setLabelPrefix: (p: string) => void
  status: BatchGeneratorStatus
  onStart: () => void
  onStop: () => void
}

export const BatchGeneratorControls = ({
  wordCount, setWordCount, runMode, setRunMode, targetQuantity, setTargetQuantity,
  targetDuration, setTargetDuration, throttle, setThrottle, autoSave, setAutoSave,
  labelPrefix, setLabelPrefix, status, onStart, onStop,
}: BatchGeneratorControlsProps): React.ReactElement => {
  const isRunning = status === 'Running'

  return (
    <div className="space-y-4">
      {/* Row 1: Word Count, Run Mode, Quantity or Seconds */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Word Count</label>
          <div className="grid grid-cols-2 h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
            {([12, 24] as const).map((wc) => (
              <button
                key={wc} type="button" disabled={isRunning} onClick={() => setWordCount(wc)}
                className={`text-xs font-medium rounded transition-colors cursor-pointer disabled:cursor-not-allowed ${
                  wordCount === wc ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {wc} Words
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Run Mode</label>
          <div className="grid grid-cols-2 h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
            {(['quantity', 'duration'] as const).map((m) => (
              <button
                key={m} type="button" disabled={isRunning} onClick={() => setRunMode(m)}
                className={`text-xs font-medium rounded transition-colors cursor-pointer disabled:cursor-not-allowed ${
                  runMode === m ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {m === 'quantity' ? 'Quantity' : 'Duration'}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            {runMode === 'quantity' ? 'Quantity (1–500 Wallets)' : 'Seconds (1–60s)'}
          </label>
          {runMode === 'quantity' ? (
            <input
              type="number" min={1} max={500} disabled={isRunning} value={targetQuantity}
              onChange={(e) => setTargetQuantity(Math.max(1, Math.min(500, Number(e.target.value) || 1)))}
              className="w-full h-9 px-3 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500 disabled:opacity-50"
            />
          ) : (
            <input
              type="number" min={1} max={60} disabled={isRunning} value={targetDuration}
              onChange={(e) => setTargetDuration(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
              className="w-full h-9 px-3 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500 disabled:opacity-50"
            />
          )}
        </div>
      </div>

      {/* Row 2: Label Prefix Input (full width, not truncated), Auto-save Toggle (OFF by default), Throttle, Primary Start/Stop Button */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end">
        <div className="sm:col-span-2 lg:col-span-4">
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Label Prefix</label>
          <input
            type="text" disabled={isRunning} value={labelPrefix}
            onChange={(e) => setLabelPrefix(e.target.value)} placeholder="Batch-Wallet-"
            className="w-full h-9 px-3 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500 disabled:opacity-50"
          />
        </div>

        <div className="lg:col-span-3">
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Auto-Save to Wallets</label>
          <button
            type="button" role="switch" aria-checked={autoSave} disabled={isRunning}
            onClick={() => setAutoSave(!autoSave)}
            className="w-full h-9 px-3 flex items-center justify-between bg-slate-950 border border-slate-800 rounded-md text-xs text-slate-200 hover:border-slate-700 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <span className="font-medium">{autoSave ? 'Enabled (ON)' : 'Disabled (OFF)'}</span>
            <span className={`w-8 h-4 flex items-center rounded-full p-0.5 transition-colors ${autoSave ? 'bg-emerald-500 justify-end' : 'bg-slate-700 justify-start'}`}>
              <span className="w-3 h-3 rounded-full bg-white" />
            </span>
          </button>
        </div>

        <div className="lg:col-span-3">
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Throttle Setting</label>
          <div className="grid grid-cols-3 h-9 rounded-md border border-slate-800 bg-slate-950 p-1">
            {(['Low', 'Medium', 'High'] as const).map((t) => (
              <button
                key={t} type="button" disabled={isRunning} onClick={() => setThrottle(t)}
                className={`text-xs font-medium rounded transition-colors cursor-pointer disabled:cursor-not-allowed ${
                  throttle === t ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="sm:col-span-2 lg:col-span-2">
          <span className="block text-xs font-medium text-transparent select-none mb-1.5" aria-hidden="true">Action</span>
          <button
            type="button" onClick={isRunning ? onStop : onStart}
            className={`w-full h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              isRunning ? 'bg-rose-600 hover:bg-rose-500 text-white' : 'bg-sky-400 hover:bg-sky-300 text-slate-950'
            }`}
          >
            {isRunning ? <><Square className="w-3.5 h-3.5 fill-current" /><span>Stop</span></> : <><Play className="w-3.5 h-3.5 fill-current" /><span>Start</span></>}
          </button>
        </div>
      </div>
    </div>
  )
}
