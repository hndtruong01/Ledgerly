// components/vault/recovery-panel.tsx — Missing BIP-39 mnemonic word recovery orchestrator with Web Worker
'use client'

import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Search, Square } from 'lucide-react'
import type {
  RecoveryFoundResult,
  RecoveryProgressResult,
  RecoveryStartCommand,
  RecoveryWorkerEvent,
} from '@/lib/recovery-worker'
import { RecoveryGrid } from '@/components/vault/recovery-grid'
import { RecoveryResultCard } from '@/components/vault/recovery-result-card'

export const RecoveryPanel = (): React.ReactElement => {
  const [wordCount, setWordCount] = useState<12 | 24>(12)
  const [targetAddress, setTargetAddress] = useState<string>('')
  const [derivationPath] = useState<string>("m/44'/60'/0'/0/0")
  const [words, setWords] = useState<string[]>(() => Array.from({ length: 12 }, () => ''))

  const [isSearching, setIsSearching] = useState<boolean>(false)
  const [progressData, setProgressData] = useState<RecoveryProgressResult | null>(null)
  const [foundResult, setFoundResult] = useState<RecoveryFoundResult | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [exhaustedNotFound, setExhaustedNotFound] = useState<boolean>(false)

  const workerRef = useRef<Worker | null>(null)

  useEffect(() => {
    return () => {
      workerRef.current?.terminate()
      workerRef.current = null
    }
  }, [])

  const handleChangeWordCount = (count: 12 | 24): void => {
    setWordCount(count)
    setWords((prev) => Array.from({ length: count }, (_, i) => prev[i] ?? ''))
    setFoundResult(null)
    setExhaustedNotFound(false)
  }

  const handlePasteFullPhrase = (phrase: string): void => {
    const tokens = phrase.trim().split(/[\s,]+/).filter(Boolean)
    setWords(Array.from({ length: wordCount }, (_, i) => tokens[i] ?? '?'))
    setFoundResult(null)
    setExhaustedNotFound(false)
  }

  const handleStartSearch = (): void => {
    const cleanAddr = targetAddress.trim().toLowerCase()
    if (!cleanAddr || !cleanAddr.startsWith('0x') || cleanAddr.length !== 42) {
      setErrorMessage('Enter a valid 42-character 0x Ethereum target address.')
      return
    }

    const currentWords = words.slice(0, wordCount)
    const missing = currentWords.filter((w) => !w || w.trim() === '?' || w.trim() === '')
    if (missing.length > 2) {
      setErrorMessage(`Found ${missing.length} missing words. Maximum 2 missing words supported.`)
      return
    }

    setErrorMessage(null)
    setFoundResult(null)
    setExhaustedNotFound(false)
    setProgressData({
      type: 'progress',
      tested: 0,
      total: missing.length === 1 ? 2048 : missing.length === 0 ? 1 : 4194304,
      ratePerSec: 0,
      elapsedMs: 0,
      validChecksums: 0,
    })
    setIsSearching(true)

    workerRef.current?.terminate()
    const worker = new Worker(new URL('@/lib/recovery-worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = worker

    worker.onmessage = (e: MessageEvent<RecoveryWorkerEvent>) => {
      const ev = e.data
      if (ev.type === 'progress') {
        setProgressData(ev)
      } else if (ev.type === 'found') {
        setFoundResult(ev)
        setIsSearching(false)
        workerRef.current?.terminate()
        workerRef.current = null
      } else if (ev.type === 'finished') {
        setIsSearching(false)
        if (!ev.found) setExhaustedNotFound(true)
        workerRef.current?.terminate()
        workerRef.current = null
      } else if (ev.type === 'error') {
        setIsSearching(false)
        setErrorMessage(ev.message)
      }
    }

    const cmd: RecoveryStartCommand = {
      type: 'start',
      knownWords: currentWords,
      targetAddress: cleanAddr,
      derivationPath,
    }
    worker.postMessage(cmd)
  }

  const handleStopSearch = (): void => {
    workerRef.current?.postMessage({ type: 'stop' })
    workerRef.current?.terminate()
    workerRef.current = null
    setIsSearching(false)
  }

  const percent = progressData && progressData.total > 0 ? Math.min(100, (progressData.tested / progressData.total) * 100) : 0

  return (
    <div className="space-y-6">
      <div className="border border-slate-800 bg-slate-900/50 rounded-lg p-6 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">Expected Target EVM Address</label>
            <input
              type="text"
              disabled={isSearching}
              value={targetAddress}
              onChange={(e) => setTargetAddress(e.target.value)}
              placeholder="0x..."
              className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">Word Count</label>
            <div className="flex rounded-md border border-slate-800 bg-slate-950 p-1">
              {(['12', '24'] as const).map((cnt) => {
                const n = Number(cnt) as 12 | 24
                return (
                  <button
                    key={cnt}
                    type="button"
                    disabled={isSearching}
                    onClick={() => handleChangeWordCount(n)}
                    className={`flex-1 py-1 text-xs font-medium rounded transition-colors ${wordCount === n ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
                  >
                    {cnt} Words
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        <RecoveryGrid
          wordCount={wordCount}
          words={words}
          onChangeWord={(idx, val) => setWords((prev) => { const n = [...prev]; n[idx] = val; return n })}
          onPasteFullPhrase={handlePasteFullPhrase}
          onClearAll={() => setWords(Array.from({ length: wordCount }, () => ''))}
          disabled={isSearching}
        />

        {errorMessage && (
          <div className="flex items-center gap-2 p-3 text-xs text-rose-400 bg-rose-950/20 border border-rose-800/60 rounded-md">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-800">
          <span className="text-xs text-slate-400 font-mono">Path: {derivationPath}</span>
          {!isSearching ? (
            <button
              type="button"
              onClick={handleStartSearch}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md transition-colors cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search Missing Words</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStopSearch}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-md transition-colors cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Stop Search</span>
            </button>
          )}
        </div>

        {isSearching && progressData && (
          <div className="space-y-2 pt-2 border-t border-slate-800">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-400">
              <span>Progress: {progressData.tested.toLocaleString()} / {progressData.total.toLocaleString()} ({percent.toFixed(1)}%)</span>
              <span>{progressData.ratePerSec.toLocaleString()} c/s · {(progressData.elapsedMs / 1000).toFixed(1)}s</span>
            </div>
            <div className="w-full h-2 bg-slate-950 border border-slate-800 rounded-full overflow-hidden">
              <div className="h-full bg-sky-400 transition-all duration-150 rounded-full" style={{ width: `${percent}%` }} />
            </div>
          </div>
        )}

        {exhaustedNotFound && (
          <div className="p-4 text-xs text-amber-300 bg-amber-950/20 border border-amber-800/60 rounded-md space-y-1">
            <p className="font-semibold">Exhaustive search completed without a match.</p>
            <p className="text-slate-400">Verify that the known words are spelled correctly and that the expected address was derived from derivation path {derivationPath}.</p>
          </div>
        )}
      </div>

      {foundResult && <RecoveryResultCard {...foundResult} />}
    </div>
  )
}
