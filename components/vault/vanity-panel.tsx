// components/vault/vanity-panel.tsx — Multi-worker vanity EVM address generator with configurable worker pool (1–8) and vault export
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Cpu, Play, RotateCcw, Save, Square } from 'lucide-react'
import { EphemeralSecretReveal } from '@/components/vault/secret-reveal-modal'
import { SUPPORTED_CHAINS } from '@/lib/rpc'
import {
  clampWorkerCount,
  createVanityWorkerPool,
  getDefaultWorkerCount,
  MAX_VANITY_HEX_LENGTH,
  MAX_VANITY_WORKERS,
  MIN_VANITY_WORKERS,
  validateVanityPattern,
} from '@/lib/vanity'
import { useWalletStore } from '@/store/wallets'

type GeneratorStatus = 'idle' | 'running' | 'found' | 'stopped' | 'error'

export const VanityPanel = (): React.ReactElement => {
  const addWallet = useWalletStore((state) => state.addWallet)
  const isUnlocked = useWalletStore((state) => state.isUnlocked)

  const [prefix, setPrefix] = useState<string>('dead')
  const [suffix, setSuffix] = useState<string>('')
  const [workerCount, setWorkerCount] = useState<number>(() => getDefaultWorkerCount())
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

  const poolRef = useRef<{ stop: () => void; workerCount: number } | null>(null)
  const privateKeyRef = useRef<`0x${string}` | null>(null)

  useEffect(() => {
    return () => {
      privateKeyRef.current = null
      poolRef.current?.stop()
      poolRef.current = null
    }
  }, [])

  const validation = useMemo(() => validateVanityPattern({ prefix, suffix }), [prefix, suffix])
  const expectedAttempts = useMemo(
    () => (validation.totalLength > 0 ? Math.pow(16, validation.totalLength) : 1),
    [validation.totalLength]
  )

  const progressPercent = useMemo((): number => {
    if (status === 'found') return 100
    if (attempts <= 0 || expectedAttempts <= 0) return 0
    return Math.min(99.5, Math.max(2, Math.round((1 - Math.exp(-attempts / expectedAttempts)) * 1000) / 10))
  }, [attempts, expectedAttempts, status])

  const handleStart = (): void => {
    if (!validation.valid) return
    poolRef.current?.stop()
    privateKeyRef.current = null
    setFoundAddress(null)
    setErrorMessage(null)
    setSavedNotice(false)
    setAttempts(0)
    setAttemptsPerSecond(0)
    setElapsedMs(0)
    setStatus('running')

    poolRef.current = createVanityWorkerPool({
      prefix: validation.cleanPrefix,
      suffix: validation.cleanSuffix,
      workerCount,
      spawnWorker: () => new Worker(new URL('@/lib/vanity-worker.ts', import.meta.url), { type: 'module' }),
      onProgress: (total, rate, elapsed) => { setAttempts(total); setAttemptsPerSecond(rate); setElapsedMs(elapsed) },
      onFound: (address, privateKey, total, elapsed) => {
        privateKeyRef.current = privateKey; setFoundAddress(address); setAttempts(total); setElapsedMs(elapsed); setStatus('found')
      },
      onStopped: (total, elapsed) => { setAttempts(total); setElapsedMs(elapsed); setStatus('stopped') },
      onError: (msg) => { setErrorMessage(msg); setStatus('error') },
    })
  }

  const handleStop = (): void => { poolRef.current?.stop(); poolRef.current = null }

  const handleReset = (): void => {
    poolRef.current?.stop()
    poolRef.current = null
    privateKeyRef.current = null
    setFoundAddress(null); setErrorMessage(null); setSavedNotice(false)
    setAttempts(0); setAttemptsPerSecond(0); setElapsedMs(0); setStatus('idle')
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
        chain: selectedChain, address: foundAddress, derivationPath: 'vanity/secp256k1', privateKey: privateKeyRef.current,
      })
      setSavedNotice(true)
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save vanity wallet')
    }
  }

  const statusLabel: Record<GeneratorStatus, { text: string; tone: string }> = {
    idle: { text: 'Idle · Ready to Search', tone: 'text-slate-400' },
    running: { text: `Running (${workerCount} Workers)`, tone: 'text-sky-400' },
    found: { text: 'Match Verified (viem)', tone: 'text-emerald-400' },
    stopped: { text: 'Stopped · Workers Terminated', tone: 'text-amber-400' },
    error: { text: 'Validation / Worker Error', tone: 'text-rose-400' },
  }

  return (
    <div className="space-y-6">
      <section className="p-6 bg-slate-900/60 border border-slate-800 rounded-lg space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Pattern & Worker Pool Configuration</h2>
            <p className="text-xs text-slate-400">
              Incremental secp256k1 point addition (@noble/curves) + Keccak-256 (@noble/hashes), reseeded every 1,000,000 attempts and verified with viem.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-400">
            <span>Status: </span><strong className={statusLabel[status].tone}>{statusLabel[status].text}</strong>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">Hex Prefix (after 0x)</label>
            <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 focus-within:border-sky-500">
              <span className="font-mono text-xs text-slate-500 select-none mr-1">0x</span>
              <input type="text" value={prefix} disabled={status === 'running'} maxLength={MAX_VANITY_HEX_LENGTH} onChange={(e) => setPrefix(e.target.value)} placeholder="dead" className="w-full bg-transparent font-mono text-sm text-slate-100 focus:outline-none disabled:opacity-50" />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">Hex Suffix (end of address)</label>
            <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 focus-within:border-sky-500">
              <input type="text" value={suffix} disabled={status === 'running'} maxLength={MAX_VANITY_HEX_LENGTH} onChange={(e) => setSuffix(e.target.value)} placeholder="beef" className="w-full bg-transparent font-mono text-sm text-slate-100 focus:outline-none disabled:opacity-50" />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Cpu className="w-3.5 h-3.5 text-sky-400" /><span>Workers ({MIN_VANITY_WORKERS}–{MAX_VANITY_WORKERS})</span>
            </label>
            <input type="number" min={MIN_VANITY_WORKERS} max={MAX_VANITY_WORKERS} disabled={status === 'running'} value={workerCount} onChange={(e) => setWorkerCount(clampWorkerCount(Number(e.target.value)))} className="w-full px-3 py-2 font-mono text-sm bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-sky-500 disabled:opacity-50" />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400 font-mono tabular-nums">
            <span>Target: 0x<strong className="text-sky-400">{validation.cleanPrefix}</strong>••••…••••<strong className="text-sky-400">{validation.cleanSuffix}</strong></span>
            <span>Budget: {validation.totalLength}/{MAX_VANITY_HEX_LENGTH} hex · Avg 1 in {expectedAttempts.toLocaleString()}</span>
          </div>
          {(!validation.valid || errorMessage) && <p className="text-xs text-rose-400">{errorMessage ?? validation.error}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button type="button" disabled={!validation.valid || status === 'running'} onClick={handleStart} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 disabled:opacity-40 cursor-pointer"><Play className="w-3.5 h-3.5" /><span>Start Generator</span></button>
          <button type="button" disabled={status !== 'running'} onClick={handleStop} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-700 rounded-lg hover:bg-slate-800 disabled:opacity-40 cursor-pointer"><Square className="w-3.5 h-3.5 text-amber-400" /><span>Stop</span></button>
          <button type="button" disabled={status === 'running' && attempts === 0} onClick={handleReset} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded-lg hover:bg-slate-800 cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /><span>Reset</span></button>
        </div>
      </section>

      <section className="p-6 bg-slate-900/60 border border-slate-800 rounded-lg space-y-4">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="font-medium text-slate-200">Multi-Worker Search Progress</span>
          <span className="font-mono tabular-nums text-slate-300">{progressPercent.toFixed(1)}% probability</span>
        </div>
        <div className="w-full h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
          <div className={`h-full transition-all duration-150 ${status === 'found' ? 'bg-emerald-400' : status === 'running' ? 'bg-sky-400' : 'bg-slate-600'}`} style={{ width: `${progressPercent}%` }} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-slate-800/80 font-mono tabular-nums">
          <div><p className="text-xs text-slate-400 font-sans">Attempts Checked</p><p className="text-lg font-semibold text-slate-100">{attempts.toLocaleString()}</p></div>
          <div><p className="text-xs text-slate-400 font-sans">Combined Speed</p><p className="text-lg font-semibold text-slate-100">{attemptsPerSecond.toLocaleString()} /s</p></div>
          <div><p className="text-xs text-slate-400 font-sans">Elapsed Time</p><p className="text-lg font-semibold text-slate-100">{(elapsedMs / 1000).toFixed(2)}s</p></div>
          <div><p className="text-xs text-slate-400 font-sans">Expected (16^N)</p><p className="text-lg font-semibold text-slate-100">{expectedAttempts.toLocaleString()}</p></div>
        </div>
      </section>

      {foundAddress && (
        <section className="p-6 bg-slate-900/60 border border-emerald-500/40 rounded-lg space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-3">
            <div>
              <h3 className="text-base font-semibold text-emerald-400">Matched & Verified Vanity Address</h3>
              <p className="text-xs text-slate-400 font-mono tabular-nums">Found after {attempts.toLocaleString()} attempts in {(elapsedMs / 1000).toFixed(2)}s</p>
            </div>
            <EphemeralSecretReveal onResolveSecret={() => privateKeyRef.current} buttonLabel="Reveal Private Key" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-950 border border-slate-800 rounded-lg">
            <code className="font-mono text-sm text-slate-100 break-all">{foundAddress}</code>
            <button type="button" onClick={() => void handleCopyAddress()} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-md hover:bg-slate-800 cursor-pointer">
              {copiedAddress ? <><Check className="w-3.5 h-3.5 text-emerald-400" /><span>Copied</span></> : <><Copy className="w-3.5 h-3.5" /><span>Copy Address</span></>}
            </button>
          </div>
          <div className="flex flex-wrap items-end gap-3 pt-1">
            <div className="space-y-1 flex-1 min-w-[180px]">
              <label className="block text-xs text-slate-400">Vault Label</label>
              <input type="text" value={walletLabel} onChange={(e) => setWalletLabel(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100" />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-slate-400">Chain</label>
              <select value={selectedChain} onChange={(e) => setSelectedChain(e.target.value)} className="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100">
                {SUPPORTED_CHAINS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <button type="button" disabled={!isUnlocked || savedNotice} onClick={() => void handleSaveToVault()} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-400 rounded-lg hover:bg-emerald-300 disabled:opacity-40 cursor-pointer">
              <Save className="w-3.5 h-3.5" /><span>{savedNotice ? 'Saved to Vault' : 'Save to Vault'}</span>
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
