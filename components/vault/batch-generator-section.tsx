// components/vault/batch-generator-section.tsx — Web Worker offline batch mnemonic generator controls with live stats
'use client'

import { useEffect, useRef, useState } from 'react'
import { Play, Square } from 'lucide-react'
import type { BatchGeneratorCommand, BatchGeneratorEvent, GeneratedWalletResult } from '@/lib/batch-generator-worker'
import { BatchGeneratorResults } from '@/components/vault/batch-generator-results'
import type { MnemonicWordCount } from '@/types/wallet'

export const BatchGeneratorSection = (): React.ReactElement => {
  const [wordCount, setWordCount] = useState<MnemonicWordCount>(12)
  const [runMode, setRunMode] = useState<'quantity' | 'duration'>('quantity')
  const [targetQuantity, setTargetQuantity] = useState<number>(50)
  const [targetDuration, setTargetDuration] = useState<number>(10)

  const [isRunning, setIsRunning] = useState<boolean>(false)
  const [liveCount, setLiveCount] = useState<number>(0)
  const [elapsedMs, setElapsedMs] = useState<number>(0)
  const [results, setResults] = useState<GeneratedWalletResult[]>([])

  const workerRef = useRef<Worker | null>(null)

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate()
        workerRef.current = null
      }
    }
  }, [])

  const handleStart = (): void => {
    if (isRunning) return

    setResults([])
    setLiveCount(0)
    setElapsedMs(0)
    setIsRunning(true)

    if (workerRef.current) workerRef.current.terminate()

    const worker = new Worker(new URL('@/lib/batch-generator-worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = worker

    worker.onmessage = (e: MessageEvent<BatchGeneratorEvent>) => {
      const ev = e.data
      if (ev.type === 'progress') {
        setLiveCount(ev.count)
        setElapsedMs(ev.elapsedMs)
        setResults((prev) => [...prev, ...ev.items])
      } else if (ev.type === 'completed') {
        setLiveCount(ev.count)
        setElapsedMs(ev.elapsedMs)
        setIsRunning(false)
        if (workerRef.current) {
          workerRef.current.terminate()
          workerRef.current = null
        }
      }
    }

    const cmd: BatchGeneratorCommand = {
      type: 'start',
      wordCount,
      runMode,
      targetQuantity,
      targetDurationSeconds: targetDuration,
    }
    worker.postMessage(cmd)
  }

  const handleStop = (): void => {
    if (!isRunning || !workerRef.current) return
    workerRef.current.postMessage({ type: 'stop' })
  }

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Offline BIP-39 Batch Generator</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Generates checksum-verified mnemonics and derives index 0 addresses in a background Web Worker. Maximum 5,000 results.
          </p>
        </div>

        {(isRunning || liveCount > 0) && (
          <div className="flex items-center gap-4 text-xs font-mono tabular-nums bg-slate-950 border border-slate-800 rounded-lg px-4 py-2">
            <div>
              <span className="text-slate-400">Generated: </span>
              <span className="text-sky-400 font-semibold">{liveCount}</span>
            </div>
            <div className="text-slate-700">|</div>
            <div>
              <span className="text-slate-400">Elapsed: </span>
              <span className="text-amber-400 font-semibold">{(elapsedMs / 1000).toFixed(1)}s</span>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Word Count</label>
          <div className="flex rounded-md border border-slate-800 bg-slate-950 p-1">
            <button
              type="button"
              disabled={isRunning}
              onClick={() => setWordCount(12)}
              className={`flex-1 py-1.5 text-xs font-medium rounded transition-colors ${wordCount === 12 ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
            >
              12 Words
            </button>
            <button
              type="button"
              disabled={isRunning}
              onClick={() => setWordCount(24)}
              className={`flex-1 py-1.5 text-xs font-medium rounded transition-colors ${wordCount === 24 ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
            >
              24 Words
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Run Mode</label>
          <div className="flex rounded-md border border-slate-800 bg-slate-950 p-1">
            <button
              type="button"
              disabled={isRunning}
              onClick={() => setRunMode('quantity')}
              className={`flex-1 py-1.5 text-xs font-medium rounded transition-colors ${runMode === 'quantity' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
            >
              By Quantity
            </button>
            <button
              type="button"
              disabled={isRunning}
              onClick={() => setRunMode('duration')}
              className={`flex-1 py-1.5 text-xs font-medium rounded transition-colors ${runMode === 'duration' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
            >
              By Duration
            </button>
          </div>
        </div>

        {runMode === 'quantity' ? (
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Target Quantity (1 to 1,000)</label>
            <input
              type="number"
              min={1}
              max={1000}
              disabled={isRunning}
              value={targetQuantity}
              onChange={(e) => setTargetQuantity(Math.max(1, Math.min(1000, Number(e.target.value) || 1)))}
              className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>
        ) : (
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Duration (1 to 300 seconds)</label>
            <input
              type="number"
              min={1}
              max={300}
              disabled={isRunning}
              value={targetDuration}
              onChange={(e) => setTargetDuration(Math.max(1, Math.min(300, Number(e.target.value) || 1)))}
              className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>
        )}

        <div className="flex items-end gap-2">
          {!isRunning ? (
            <button
              type="button"
              onClick={handleStart}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md cursor-pointer h-[38px]"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Start Generator</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStop}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-md cursor-pointer h-[38px]"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Stop Generator</span>
            </button>
          )}
        </div>
      </div>

      <BatchGeneratorResults items={results} onClear={() => setResults([])} />
    </section>
  )
}
