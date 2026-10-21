// components/vault/batch-generator-section.tsx — Web Worker offline batch generator with auto-save to wallets
'use client'

import { useEffect, useRef, useState } from 'react'
import type {
  BatchGeneratorCommand,
  BatchGeneratorEvent,
  BatchThrottle,
  GeneratedWalletResult,
} from '@/lib/batch-generator-worker'
import { BatchGeneratorControls } from '@/components/vault/batch-generator-controls'
import { BatchGeneratorResults } from '@/components/vault/batch-generator-results'
import { useWalletStore } from '@/store/wallets'
import type { MnemonicWordCount } from '@/types/wallet'

export const BatchGeneratorSection = (): React.ReactElement => {
  const [wordCount, setWordCount] = useState<MnemonicWordCount>(12)
  const [runMode, setRunMode] = useState<'quantity' | 'duration'>('quantity')
  const [targetQuantity, setTargetQuantity] = useState<number>(50)
  const [targetDuration, setTargetDuration] = useState<number>(10)
  const [throttle, setThrottle] = useState<BatchThrottle>('Medium')
  const [autoSave, setAutoSave] = useState<boolean>(true)
  const [labelPrefix, setLabelPrefix] = useState<string>('Batch-')

  const [isRunning, setIsRunning] = useState<boolean>(false)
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

  const handleStart = (): void => {
    if (isRunning) return
    setResults([])
    setLiveCount(0)
    setSavedCount(0)
    setElapsedMs(0)
    setIsRunning(true)

    // Enforce strictly one worker at all times
    if (workerRef.current) {
      workerRef.current.terminate()
      workerRef.current = null
    }

    const worker = new Worker(new URL('@/lib/batch-generator-worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = worker

    worker.onmessage = (e: MessageEvent<BatchGeneratorEvent>) => {
      const ev = e.data
      if (ev.type === 'progress') {
        setLiveCount(ev.count)
        setElapsedMs(ev.elapsedMs)
        if (ev.items.length > 0) {
          setResults((prev) => [...prev, ...ev.items])
          if (autoSaveRef.current) {
            const add = useWalletStore.getState().addWallet
            const prefix = prefixRef.current.trim() || 'Batch-'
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
                } catch {
                  // Ignore per-item save failures
                }
              }
            })()
          }
        }
      } else if (ev.type === 'completed' || ev.type === 'error') {
        if (ev.type === 'completed') {
          setLiveCount(ev.count)
          setElapsedMs(ev.elapsedMs)
        }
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
      targetQuantity: Math.min(500, Math.max(1, targetQuantity)),
      targetDurationSeconds: Math.min(60, Math.max(1, targetDuration)),
      throttle,
    }
    worker.postMessage(cmd)
  }

  const handleStop = (): void => {
    // Terminate worker immediately on stop
    if (workerRef.current) {
      workerRef.current.terminate()
      workerRef.current = null
    }
    setIsRunning(false)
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

        {(isRunning || liveCount > 0) && (
          <div className="flex items-center gap-4 text-xs font-mono tabular-nums bg-slate-950 border border-slate-800 rounded-lg px-4 py-2">
            <div>
              <span className="text-slate-400">Generated: </span>
              <span className="text-sky-400 font-semibold">{liveCount}</span>
            </div>
            {autoSave && (
              <>
                <div className="text-slate-700">|</div>
                <div>
                  <span className="text-slate-400">Saved: </span>
                  <span className="text-emerald-400 font-semibold">{savedCount}</span>
                </div>
              </>
            )}
            <div className="text-slate-700">|</div>
            <div>
              <span className="text-slate-400">Elapsed: </span>
              <span className="text-amber-400 font-semibold">{(elapsedMs / 1000).toFixed(1)}s</span>
            </div>
          </div>
        )}
      </div>

      <BatchGeneratorControls
        wordCount={wordCount}
        setWordCount={setWordCount}
        runMode={runMode}
        setRunMode={setRunMode}
        targetQuantity={targetQuantity}
        setTargetQuantity={setTargetQuantity}
        targetDuration={targetDuration}
        setTargetDuration={setTargetDuration}
        throttle={throttle}
        setThrottle={setThrottle}
        autoSave={autoSave}
        setAutoSave={setAutoSave}
        labelPrefix={labelPrefix}
        setLabelPrefix={setLabelPrefix}
        isRunning={isRunning}
        onStart={handleStart}
        onStop={handleStop}
      />

      <BatchGeneratorResults items={results} onClear={() => setResults([])} />
    </section>
  )
}
