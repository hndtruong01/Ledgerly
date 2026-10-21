// components/vault/vanity-panel.tsx — Interactive Web Worker vanity EVM address generator with progress bars and status indicators
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Play, Save, Square, RotateCcw } from 'lucide-react'
import {
  MAX_VANITY_HEX_LENGTH,
  validateVanityPattern,
  type VanityWorkerCommand,
  type VanityWorkerEvent,
} from '@/lib/vanity'
import { SUPPORTED_CHAINS } from '@/lib/rpc'
import { useWalletStore } from '@/store/wallets'
import { EphemeralSecretReveal } from '@/components/vault/secret-reveal-modal'

type GeneratorStatus = 'idle' | 'running' | 'found' | 'stopped' | 'error'

export const VanityPanel = (): React.ReactElement => {
  const addWallet = useWalletStore((state) => state.addWallet)
  const isUnlocked = useWalletStore((state) => state.isUnlocked)

  const [prefix, setPrefix] = useState<string>('dead')
  const [suffix, setSuffix] = useState<string>('')
  const [status, setStatus] = useState<GeneratorStatus>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [attempts, setAttempts] = useState<number>(0)
  const [attemptsPerSecond, setAttemptsPerSecond] = useState<number>(0)
  const [elapsedMs, setElapsedMs] = useState<number>(0)
  const [foundAddress, setFoundAddress] = useState<string | null>(null)
  const [copiedAddress, setCopiedAddress] = useState<boolean>(false)
  const [walletLabel, setWalletLabel] = useState<string>('Vanity EVM Wallet')
  const [selectedChain, setSelectedChain] = useState<string>('ethereum')
  const [savedNotice, setSavedNotice] = useState<boolean>(false)

  const workerRef = useRef<Worker | null>(null)
  const privateKeyRef = useRef<`0x${string}` | null>(null)

  const validation = useMemo(
    () => validateVanityPattern({ prefix, suffix }),
    [prefix, suffix]
  )

  const expectedAttempts = useMemo(
    () =>
      validation.totalLength > 0 ? Math.pow(16, validation.totalLength) : 1,
    [validation.totalLength]
  )

  const progressPercent = useMemo((): number => {
    if (status === 'found') return 100
    if (attempts <= 0 || expectedAttempts <= 0) return 0
    const prob = 1 - Math.exp(-attempts / expectedAttempts)
    return Math.min(99.5, Math.max(2, Math.round(prob * 1000) / 10))
  }, [attempts, expectedAttempts, status])

  useEffect(() => {
    return () => {
      privateKeyRef.current = null
      if (workerRef.current) {
        workerRef.current.terminate()
        workerRef.current = null
      }
    }
  }, [])

  const handleStart = (): void => {
    if (!validation.valid) return
    privateKeyRef.current = null
    setFoundAddress(null)
    setErrorMessage(null)
    setSavedNotice(false)
    setAttempts(0)
    setAttemptsPerSecond(0)
    setElapsedMs(0)
    setStatus('running')

    if (workerRef.current) {
      workerRef.current.terminate()
      workerRef.current = null
    }

    const worker = new Worker(new URL('@/lib/vanity-worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = worker

    worker.onmessage = (e: MessageEvent<VanityWorkerEvent>) => {
      const event = e.data
      if (event.type === 'progress') {
        setAttempts(event.attempts)
        setAttemptsPerSecond(event.attemptsPerSecond)
        setElapsedMs(event.elapsedMs)
      } else if (event.type === 'found') {
        privateKeyRef.current = event.privateKey
        setFoundAddress(event.address)
        setAttempts(event.attempts)
        setElapsedMs(event.elapsedMs)
        setStatus('found')
      } else if (event.type === 'stopped') {
        setAttempts(event.attempts)
        setElapsedMs(event.elapsedMs)
        setStatus('stopped')
      } else if (event.type === 'error') {
        setErrorMessage(event.message)
        setStatus('error')
      }
    }

    worker.onerror = (err: ErrorEvent) => {
      setErrorMessage(err.message || 'Vanity Web Worker execution error')
      setStatus('error')
    }

    const cmd: VanityWorkerCommand = {
      type: 'start',
      prefix: validation.cleanPrefix,
      suffix: validation.cleanSuffix,
    }
    worker.postMessage(cmd)
  }

  const handleStop = (): void => {
    if (workerRef.current) {
      workerRef.current.postMessage({ type: 'stop' })
    }
  }

  const handleReset = (): void => {
    if (workerRef.current) {
      workerRef.current.terminate()
      workerRef.current = null
    }
    privateKeyRef.current = null
    setFoundAddress(null)
    setErrorMessage(null)
    setSavedNotice(false)
    setAttempts(0)
    setAttemptsPerSecond(0)
    setElapsedMs(0)
    setStatus('idle')
  }

  const handleCopyAddress = async (): Promise<void> => {
    if (!foundAddress) return
    await navigator.clipboard.writeText(foundAddress)
    setCopiedAddress(true)
    setTimeout(() => setCopiedAddress(false), 2000)
  }

  const handleSaveToVault = async (): Promise<void> => {
    if (!foundAddress || !privateKeyRef.current || !isUnlocked) return
    try {
      await addWallet({
        label: walletLabel.trim() || `Vanity 0x${validation.cleanPrefix}`,
        chain: selectedChain,
        address: foundAddress,
        derivationPath: 'vanity/secp256k1',
        privateKey: privateKeyRef.current,
      })
      setSavedNotice(true)
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to save vanity wallet'
      )
    }
  }

  const statusLabel: Record<GeneratorStatus, { text: string; tone: string }> = {
    idle: { text: 'Idle · Ready to Search', tone: 'text-slate-400' },
    running: { text: 'Running in Web Worker', tone: 'text-sky-400' },
    found: { text: 'Match Found', tone: 'text-emerald-400' },
    stopped: { text: 'Stopped by User', tone: 'text-amber-400' },
    error: { text: 'Validation / Worker Error', tone: 'text-rose-400' },
  }

  return (
    <div className="space-y-8">
      <section className="p-6 bg-slate-900/60 border border-slate-800 rounded-lg space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Pattern Configuration
            </h2>
            <p className="text-xs text-slate-400">
              Case-insensitive hexadecimal match up to {MAX_VANITY_HEX_LENGTH}{' '}
              combined characters. Keys are generated via Web Worker
              crypto.getRandomValues.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-400">
            <span>Status: </span>
            <strong className={statusLabel[status].tone}>
              {statusLabel[status].text}
            </strong>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">
              Hex Prefix (after 0x)
            </label>
            <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 focus-within:border-sky-500">
              <span className="font-mono text-xs text-slate-500 select-none mr-1">
                0x
              </span>
              <input
                type="text"
                value={prefix}
                disabled={status === 'running'}
                maxLength={MAX_VANITY_HEX_LENGTH}
                onChange={(e) => setPrefix(e.target.value)}
                placeholder="dead"
                className="w-full bg-transparent font-mono text-sm text-slate-100 focus:outline-none disabled:opacity-50"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">
              Hex Suffix (end of address)
            </label>
            <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 focus-within:border-sky-500">
              <input
                type="text"
                value={suffix}
                disabled={status === 'running'}
                maxLength={MAX_VANITY_HEX_LENGTH}
                onChange={(e) => setSuffix(e.target.value)}
                placeholder="beef"
                className="w-full bg-transparent font-mono text-sm text-slate-100 focus:outline-none disabled:opacity-50"
              />
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400 font-mono tabular-nums">
            <span>
              Target Preview: 0x
              <strong className="text-sky-400">
                {validation.cleanPrefix || ''}
              </strong>
              {'••••…••••'}
              <strong className="text-sky-400">
                {validation.cleanSuffix || ''}
              </strong>
            </span>
            <span>
              Pattern Budget: {validation.totalLength} / {MAX_VANITY_HEX_LENGTH}{' '}
              hex chars · Avg 1 in {expectedAttempts.toLocaleString()}
            </span>
          </div>
          <div className="w-full h-1.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
            <div
              className={`h-full transition-all duration-150 ${
                validation.totalLength > MAX_VANITY_HEX_LENGTH
                  ? 'bg-rose-500'
                  : 'bg-sky-500'
              }`}
              style={{
                width: `${Math.min(100, (validation.totalLength / MAX_VANITY_HEX_LENGTH) * 100)}%`,
              }}
            />
          </div>
          {(!validation.valid || errorMessage) && (
            <p className="text-xs text-rose-400">
              {errorMessage ?? validation.error}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            disabled={!validation.valid || status === 'running'}
            onClick={handleStart}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Start Generator</span>
          </button>

          <button
            type="button"
            disabled={status !== 'running'}
            onClick={handleStop}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-700 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Square className="w-3.5 h-3.5 text-amber-400" />
            <span>Stop</span>
          </button>

          <button
            type="button"
            disabled={status === 'running' && attempts === 0}
            onClick={handleReset}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </section>

      <section className="p-6 bg-slate-900/60 border border-slate-800 rounded-lg space-y-5">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="font-medium text-slate-200">
            Web Worker Search Progress & Probability
          </span>
          <span className="font-mono tabular-nums text-slate-300">
            {progressPercent.toFixed(1)}% cumulative probability
          </span>
        </div>

        <div className="w-full h-2.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
          <div
            className={`h-full transition-all duration-150 ${
              status === 'found'
                ? 'bg-emerald-400'
                : status === 'running'
                  ? 'bg-sky-400'
                  : 'bg-slate-600'
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-slate-800/80 font-mono tabular-nums">
          <div>
            <p className="text-xs text-slate-400 font-sans">Attempts Checked</p>
            <p className="text-lg font-semibold text-slate-100">
              {attempts.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400 font-sans">Worker Speed</p>
            <p className="text-lg font-semibold text-slate-100">
              {attemptsPerSecond.toLocaleString()} /s
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400 font-sans">Elapsed Time</p>
            <p className="text-lg font-semibold text-slate-100">
              {(elapsedMs / 1000).toFixed(2)}s
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400 font-sans">Expected (16^N)</p>
            <p className="text-lg font-semibold text-slate-100">
              {expectedAttempts.toLocaleString()}
            </p>
          </div>
        </div>
      </section>

      {foundAddress && (
        <section className="p-6 bg-slate-900/60 border border-emerald-500/40 rounded-lg space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <h3 className="text-base font-semibold text-emerald-400">
                Matched Vanity Address
              </h3>
              <p className="text-xs text-slate-400 font-mono tabular-nums">
                Discovered after {attempts.toLocaleString()} attempts in{' '}
                {(elapsedMs / 1000).toFixed(2)}s
              </p>
            </div>
            <EphemeralSecretReveal
              onResolveSecret={() => privateKeyRef.current}
              buttonLabel="Reveal Private Key"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-slate-950 border border-slate-800 rounded-lg">
            <code className="font-mono text-sm text-slate-100 break-all">
              {foundAddress}
            </code>
            <button
              type="button"
              onClick={() => void handleCopyAddress()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-md hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {copiedAddress ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Address</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-end gap-3 pt-2">
            <div className="space-y-1 flex-1 min-w-[180px]">
              <label className="block text-xs text-slate-400">
                Save to Encrypted Vault Label
              </label>
              <input
                type="text"
                value={walletLabel}
                onChange={(e) => setWalletLabel(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-slate-400">Chain</label>
              <select
                value={selectedChain}
                onChange={(e) => setSelectedChain(e.target.value)}
                className="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
              >
                {SUPPORTED_CHAINS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={!isUnlocked || savedNotice}
              onClick={() => void handleSaveToVault()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-400 rounded-lg hover:bg-emerald-300 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savedNotice ? 'Saved to Vault' : 'Save to Vault'}</span>
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
