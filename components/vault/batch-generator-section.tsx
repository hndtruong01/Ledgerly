// components/vault/batch-generator-section.tsx — Web Worker offline batch generator with status pill, progress bar, and optional auto-save
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BatchGeneratorControls,
  type BatchGeneratorStatus,
} from '@/components/vault/batch-generator-controls'
import { BatchGeneratorResults } from '@/components/vault/batch-generator-results'
import type {
  BatchGeneratorCommand,
  BatchGeneratorEvent,
  BatchThrottle,
  GeneratedWalletResult,
} from '@/lib/batch-generator-worker'
import { useWalletStore } from '@/store/wallets'
import type { MnemonicWordCount } from '@/types/wallet'

const STATUS_PILL_STYLES: Record<BatchGeneratorStatus, string> = {
  Idle: 'bg-slate-800/80 text-slate-300 border-slate-700',
  Running: 'bg-sky-950/80 text-sky-300 border-sky-500/60',
  Done: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/60',
  Stopped: 'bg-amber-950/80 text-amber-300 border-amber-500/60',
}

export const BatchGeneratorSection = (): React.ReactElement => {
  const [wordCount, setWordCount] = useState<MnemonicWordCount>(12)
  const [runMode, setRunMode] = useState<'quantity' | 'duration'>('quantity')
  const [targetQuantity, setTargetQuantity] = useState<number>(50)
  const [targetDuration, setTargetDuration] = useState<number>(10)
  const [throttle, setThrottle] = useState<BatchThrottle>('Medium')
  const [autoSave, setAutoSave] = useState<boolean>(false)
  const [labelPrefix, setLabelPrefix] = useState<string>('Batch-Wallet-')

  const [status, setStatus] = useState<BatchGeneratorStatus>('Idle')
  const [liveCount, setLiveCount] = useState<number>(0)
  const [savedCount, setSavedCount] = useState<number>(0)
  const [elapsedMs, setElapsedMs] = useState<number>(0)
  const [results, setResults] = useState<GeneratedWalletResult[]>([])

  const workerRef = useRef<Worker | null>(null)
  const autoSaveRef = useRef<boolean>(autoSave)
  const prefixRef = useRef<string>(labelPrefix)

  useEffect(() => {
    autoSaveRef.current = autoSave
    prefixRef.current = labelPrefix
  }, [autoSave, labelPrefix])

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate()
        workerRef.current = null
      }
    }
  }, [])

  const progressPercent = useMemo((): number => {
    if (status === 'Done') return 100
    if (status === 'Idle') return 0
    if (runMode === 'quantity') {
      const denom = Math.max(1, targetQuantity)
      return Math.min(100, Math.round((liveCount / denom) * 100))
    }
    const denomMs = Math.max(1000, targetDuration * 1000)
    return Math.min(100, Math.round((elapsedMs / denomMs) * 100))
  }, [status, runMode, liveCount, targetQuantity, elapsedMs, targetDuration])

  const handleStart = (): void => {
    if (status === 'Running') return
    // Reset counters on Start
    setResults([])
    setLiveCount(0)
    setSavedCount(0)
    setElapsedMs(0)
    setStatus('Running')

    if (workerRef.current) {
      workerRef.current.terminate()
      workerRef.current = null
    }

    const worker = new Worker(
      new URL('@/lib/batch-generator-worker.ts', import.meta.url),
      { type: 'module' }
    )
    workerRef.current = worker

    worker.onmessage = (e: MessageEvent<BatchGeneratorEvent>): void => {
      const ev = e.data
      if (ev.type === 'progress') {
        setLiveCount(ev.count)
        setElapsedMs(ev.elapsedMs)
        if (ev.items.length > 0) {
          setResults((prev) => [...prev, ...ev.items])
          if (autoSaveRef.current) {
            const add = useWalletStore.getState().addWallet
            const prefix = prefixRef.current.trim() || 'Batch-Wallet-'
            void (async () => {
              for (const item of ev.items) {
                try {
                  await add({
                    label: `${prefix}${item.index}`,
                    chain: 'ethereum',
                    address: item.address,
                    derivationPath: "m/44'/60'/0'/0/0",
                    seedPhrase: item.phrase,
                  })
                  setSavedCount((c) => c + 1)
                } catch {}
              }
            })()
          }
        }
      } else if (ev.type === 'completed') {
        setLiveCount(ev.count)
        setElapsedMs(ev.elapsedMs)
        setStatus('Done')
        workerRef.current?.terminate()
        workerRef.current = null
      } else if (ev.type === 'error') {
        setStatus('Stopped')
        workerRef.current?.terminate()
        workerRef.current = null
      }
    }

    const cmd: BatchGeneratorCommand = {
      type: 'start',
      wordCount,
      runMode,
      targetQuantity: Math.min(500, Math.max(1, targetQuantity)),
      targetDurationSeconds: Math.min(60, Math.max(1, targetDuration)),
      throttle,
    }
    worker.postMessage(cmd)
  }

  const handleStop = (): void => {
    if (workerRef.current) {
      workerRef.current.terminate()
      workerRef.current = null
    }
    setStatus('Stopped')
  }

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">BIP-39 Batch Wallet Generator</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Generates checksum-verified mnemonics, derives index 0 addresses, and inspects seed phrases side by side.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded border ${STATUS_PILL_STYLES[status]}`}>
            <span className={`w-2 h-2 rounded-full ${status === 'Running' ? 'bg-sky-400 animate-pulse' : status === 'Done' ? 'bg-emerald-400' : status === 'Stopped' ? 'bg-amber-400' : 'bg-slate-400'}`} />
            <span>{status}</span>
          </span>

          <div className="flex items-center gap-3 text-xs font-mono tabular-nums bg-slate-950 border border-slate-800 rounded-md px-3 py-1.5">
            <span>Generated: <strong className="text-sky-400">{liveCount}</strong></span>
            <span className="text-slate-700">|</span>
            <span>Saved: <strong className="text-emerald-400">{savedCount}</strong></span>
            <span className="text-slate-700">|</span>
            <span>Elapsed: <strong className="text-amber-400">{(elapsedMs / 1000).toFixed(1)}s</strong></span>
          </div>
        </div>
      </div>

      <BatchGeneratorControls
        wordCount={wordCount} setWordCount={setWordCount}
        runMode={runMode} setRunMode={setRunMode}
        targetQuantity={targetQuantity} setTargetQuantity={setTargetQuantity}
        targetDuration={targetDuration} setTargetDuration={setTargetDuration}
        throttle={throttle} setThrottle={setThrottle}
        autoSave={autoSave} setAutoSave={setAutoSave}
        labelPrefix={labelPrefix} setLabelPrefix={setLabelPrefix}
        status={status} onStart={handleStart} onStop={handleStop}
      />

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-400">
          <span>Batch Progress ({status})</span>
          <span>{progressPercent}%</span>
        </div>
        <div className="w-full h-2 bg-slate-950 border border-slate-800 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-150 ${
              status === 'Done' ? 'bg-emerald-400' : status === 'Stopped' ? 'bg-amber-400' : 'bg-sky-400'
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      <BatchGeneratorResults items={results} onClear={() => { setResults([]); setLiveCount(0); setSavedCount(0); setElapsedMs(0); setStatus('Idle') }} />
    </section>
  )
}
