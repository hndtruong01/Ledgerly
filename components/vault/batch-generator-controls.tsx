// components/vault/batch-generator-controls.tsx — Controls bar for batch mnemonic generation
'use client'

import { Play, Square } from 'lucide-react'
import type { BatchThrottle } from '@/lib/batch-generator-worker'
import type { MnemonicWordCount } from '@/types/wallet'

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
  isRunning: boolean
  onStart: () => void
  onStop: () => void
}

export const BatchGeneratorControls = ({
  wordCount,
  setWordCount,
  runMode,
  setRunMode,
  targetQuantity,
  setTargetQuantity,
  targetDuration,
  setTargetDuration,
  throttle,
  setThrottle,
  autoSave,
  setAutoSave,
  labelPrefix,
  setLabelPrefix,
  isRunning,
  onStart,
  onStop,
}: BatchGeneratorControlsProps): React.ReactElement => {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
      <div>
        <label className="block text-xs font-medium text-slate-300 mb-1.5">Words</label>
        <div className="flex rounded-md border border-slate-800 bg-slate-950 p-1">
          <button
            type="button"
            disabled={isRunning}
            onClick={() => setWordCount(12)}
            className={`flex-1 py-1 text-xs font-medium rounded transition-colors ${wordCount === 12 ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
          >
            12
          </button>
          <button
            type="button"
            disabled={isRunning}
            onClick={() => setWordCount(24)}
            className={`flex-1 py-1 text-xs font-medium rounded transition-colors ${wordCount === 24 ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
          >
            24
          </button>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-300 mb-1.5">Mode</label>
        <div className="flex rounded-md border border-slate-800 bg-slate-950 p-1">
          <button
            type="button"
            disabled={isRunning}
            onClick={() => setRunMode('quantity')}
            className={`flex-1 py-1 text-xs font-medium rounded transition-colors ${runMode === 'quantity' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
          >
            Qty
          </button>
          <button
            type="button"
            disabled={isRunning}
            onClick={() => setRunMode('duration')}
            className={`flex-1 py-1 text-xs font-medium rounded transition-colors ${runMode === 'duration' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
          >
            Time
          </button>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-300 mb-1.5">
          {runMode === 'quantity' ? 'Target (1–500)' : 'Duration (1–60s)'}
        </label>
        {runMode === 'quantity' ? (
          <input
            type="number"
            min={1}
            max={500}
            disabled={isRunning}
            value={targetQuantity}
            onChange={(e) => setTargetQuantity(Math.max(1, Math.min(500, Number(e.target.value) || 1)))}
            className="w-full px-3 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500 h-[34px]"
          />
        ) : (
          <input
            type="number"
            min={1}
            max={60}
            disabled={isRunning}
            value={targetDuration}
            onChange={(e) => setTargetDuration(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
            className="w-full px-3 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500 h-[34px]"
          />
        )}
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-300 mb-1.5">Throttle</label>
        <div className="flex rounded-md border border-slate-800 bg-slate-950 p-1">
          {(['Low', 'Medium', 'High'] as const).map((t) => (
            <button
              key={t}
              type="button"
              disabled={isRunning}
              onClick={() => setThrottle(t)}
              className={`flex-1 py-1 text-[11px] font-medium rounded transition-colors ${throttle === t ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-300 mb-1.5">Auto-Save</label>
        <div className="flex items-center gap-1.5 h-[34px] px-2 bg-slate-950 border border-slate-800 rounded-md">
          <input
            id="auto-save-wallets"
            type="checkbox"
            disabled={isRunning}
            checked={autoSave}
            onChange={(e) => setAutoSave(e.target.checked)}
            className="w-3.5 h-3.5 rounded text-sky-500 focus:ring-0 focus:ring-offset-0 bg-slate-900 border-slate-700 cursor-pointer"
          />
          <label htmlFor="auto-save-wallets" className="text-[11px] text-slate-300 cursor-pointer select-none">
            Save
          </label>
          {autoSave && (
            <input
              type="text"
              disabled={isRunning}
              value={labelPrefix}
              onChange={(e) => setLabelPrefix(e.target.value)}
              placeholder="Tag"
              className="w-16 ml-auto px-1.5 py-0.5 text-[11px] font-mono bg-slate-900 border border-slate-800 rounded text-slate-200 focus:outline-none focus:border-sky-500"
            />
          )}
        </div>
      </div>

      <div>
        {!isRunning ? (
          <button
            type="button"
            onClick={onStart}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer h-[34px] transition-colors"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Start</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onStop}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-md cursor-pointer h-[34px] transition-colors"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>Stop</span>
          </button>
        )}
      </div>
    </div>
  )
}
