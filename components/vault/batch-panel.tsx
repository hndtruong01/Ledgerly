// components/vault/batch-panel.tsx — Automated batch HD wallet generator with live address table, CSV export, and encrypted vault persistence
'use client'

import { useRef, useState } from 'react'
import { Check, Copy, Download, Play, Square } from 'lucide-react'
import { generate, validate } from '@/lib/bip39'
import { DEFAULT_DERIVATION_PATH, derive } from '@/lib/derive'
import { useWalletStore } from '@/store/wallets'
import type { MnemonicWordCount } from '@/types/wallet'

interface BatchGeneratedRecord {
  id: string
  label: string
  address: string
  time: string
}

export const BatchPanel = (): React.ReactElement => {
  const isUnlocked = useWalletStore((state) => state.isUnlocked)
  const addWallet = useWalletStore((state) => state.addWallet)

  const [wordCount, setWordCount] = useState<MnemonicWordCount>(12)
  const [quantity, setQuantity] = useState<number>(10)
  const [intervalSec, setIntervalSec] = useState<number>(0)
  const [labelPrefix, setLabelPrefix] = useState<string>('Batch-')

  const [isRunning, setIsRunning] = useState<boolean>(false)
  const [currentProgress, setCurrentProgress] = useState<number>(0)
  const [targetQuantity, setTargetQuantity] = useState<number>(0)
  const [generatedList, setGeneratedList] = useState<BatchGeneratedRecord[]>([])
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const abortRef = useRef<boolean>(false)

  const handleStart = async (): Promise<void> => {
    if (!isUnlocked) {
      setStatusMessage('Vault must be unlocked before generating batch wallets.')
      return
    }

    const safeQty = Math.max(1, Math.min(100, Math.floor(quantity) || 1))
    const safeInterval = Math.max(0, Math.min(60, Math.floor(intervalSec) || 0))
    const safePrefix = labelPrefix.trim() || 'Wallet-'

    abortRef.current = false
    setIsRunning(true)
    setCurrentProgress(0)
    setTargetQuantity(safeQty)
    setStatusMessage(`Generating ${safeQty} wallets...`)

    for (let i = 0; i < safeQty; i += 1) {
      if (abortRef.current) {
        setStatusMessage(`Batch stopped after ${i} wallet(s).`)
        break
      }

      try {
        const phrase = generate(wordCount)
        if (!validate(phrase)) {
          throw new Error('Refusing to save: generated phrase failed BIP-39 validation')
        }
        const address = derive(phrase, DEFAULT_DERIVATION_PATH)
        const label = `${safePrefix}${i + 1}`
        const time = new Date().toLocaleTimeString()

        const saved = await addWallet({
          label,
          chain: 'ethereum',
          address,
          derivationPath: DEFAULT_DERIVATION_PATH,
          seedPhrase: phrase,
        })

        const record: BatchGeneratedRecord = {
          id: saved.id,
          label,
          address,
          time,
        }

        setGeneratedList((prev) => [record, ...prev])
        setCurrentProgress(i + 1)

        if (i < safeQty - 1 && safeInterval > 0) {
          await new Promise((resolve) => {
            const timeoutId = setTimeout(resolve, safeInterval * 1000)
            const checkAbort = setInterval(() => {
              if (abortRef.current) {
                clearTimeout(timeoutId)
                clearInterval(checkAbort)
                resolve(null)
              }
            }, 100)
          })
        }
      } catch (err: unknown) {
        setStatusMessage(err instanceof Error ? err.message : 'Batch generation error')
        break
      }
    }

    if (!abortRef.current) {
      setStatusMessage(`Completed ${safeQty} wallets. All saved encrypted in vault.`)
    }
    setIsRunning(false)
  }

  const handleStop = (): void => {
    abortRef.current = true
    setIsRunning(false)
  }

  const handleCopy = async (id: string, text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 1500)
    } catch {
      setCopiedId(null)
    }
  }

  const handleExportCsv = (): void => {
    if (generatedList.length === 0) return
    const header = 'label,address,time'
    const rows = generatedList.map((r) => `"${r.label}","${r.address}","${r.time}"`)
    const csvContent = [header, ...rows].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `batch-wallets-${Date.now()}.csv`
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-8">
      <section className="p-6 bg-slate-900/60 border border-slate-800 rounded-lg space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Batch Wallet Generator</h2>
            <p className="text-xs text-slate-400">
              Generates unique BIP-39 mnemonic phrases via crypto.getRandomValues, derives EVM index 0 addresses, and saves them directly to your encrypted vault.
            </p>
          </div>
          {!isUnlocked && (
            <span className="text-xs text-amber-400 font-mono">Vault locked · Unlock to generate</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">Word Count</label>
            <select
              value={wordCount}
              disabled={isRunning}
              onChange={(e) => setWordCount(Number(e.target.value) as MnemonicWordCount)}
              className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-sky-500"
            >
              <option value={12}>12 words</option>
              <option value={24}>24 words</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">Quantity (1–100)</label>
            <input
              type="number"
              min={1}
              max={100}
              value={quantity}
              disabled={isRunning}
              onChange={(e) => setQuantity(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
              className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-sky-500 font-mono tabular-nums"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">Interval (0–60s)</label>
            <input
              type="number"
              min={0}
              max={60}
              value={intervalSec}
              disabled={isRunning}
              onChange={(e) => setIntervalSec(Math.max(0, Math.min(60, Number(e.target.value) || 0)))}
              className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-sky-500 font-mono tabular-nums"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">Label Prefix</label>
            <input
              type="text"
              value={labelPrefix}
              disabled={isRunning}
              onChange={(e) => setLabelPrefix(e.target.value)}
              placeholder="e.g. Batch-"
              className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>

        {isRunning && (
          <div className="space-y-2">
            <div className="flex justify-between text-xs font-mono text-slate-400">
              <span>Progress: {currentProgress} / {targetQuantity}</span>
              <span>{Math.round((currentProgress / targetQuantity) * 100)}%</span>
            </div>
            <div className="w-full h-1.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
              <div
                className="h-full bg-sky-500 transition-all duration-200"
                style={{ width: `${(currentProgress / targetQuantity) * 100}%` }}
              />
            </div>
          </div>
        )}

        {statusMessage && <p className="text-xs font-mono text-slate-400">{statusMessage}</p>}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!isUnlocked || isRunning}
            onClick={() => void handleStart()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Start</span>
          </button>

          <button
            type="button"
            disabled={!isRunning}
            onClick={handleStop}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-700 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Square className="w-3.5 h-3.5 text-amber-400" />
            <span>Stop</span>
          </button>

          {generatedList.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-200 bg-slate-950 border border-slate-800 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              <span>Export addresses as CSV</span>
            </button>
          )}
        </div>
      </section>

      <section className="p-6 bg-slate-900/60 border border-slate-800 rounded-lg space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h3 className="text-sm font-semibold text-slate-200">Generated Wallets in this Session</h3>
          <span className="text-xs font-mono tabular-nums text-slate-400">Total: {generatedList.length}</span>
        </div>

        {generatedList.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center">
            No wallets generated in this session yet. Configure options above and click Start.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs font-mono">
              <thead>
                <tr className="text-slate-400 border-b border-slate-800/80 text-left">
                  <th className="py-2.5 px-3">Label</th>
                  <th className="py-2.5 px-3">Address</th>
                  <th className="py-2.5 px-3">Time</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40">
                {generatedList.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 px-3 text-slate-200 font-semibold">{item.label}</td>
                    <td className="py-2.5 px-3 text-slate-300 break-all select-all">{item.address}</td>
                    <td className="py-2.5 px-3 text-slate-500 tabular-nums whitespace-nowrap">{item.time}</td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleCopy(item.id, item.address)}
                        className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        {copiedId === item.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-400">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
