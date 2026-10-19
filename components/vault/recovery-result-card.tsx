// components/vault/recovery-result-card.tsx — Display recovered mnemonic with word highlights and save action
'use client'

import { useState } from 'react'
import { Check, CheckCircle2, Copy, PlusCircle } from 'lucide-react'
import { useWalletStore } from '@/store/wallets'

interface RecoveryResultCardProps {
  phrase: string
  recoveredWords: Array<{ index: number; word: string }>
  address: string
  tested: number
  elapsedMs: number
}

export const RecoveryResultCard = ({
  phrase,
  recoveredWords,
  address,
  tested,
  elapsedMs,
}: RecoveryResultCardProps): React.ReactElement => {
  const addWallet = useWalletStore((state) => state.addWallet)
  const [copiedType, setCopiedType] = useState<'phrase' | 'words' | null>(null)
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false)
  const [isSaving, setIsSaving] = useState<boolean>(false)

  const words = phrase.split(' ')
  const recoveredIndices = new Set(recoveredWords.map((r) => r.index))

  const handleCopyPhrase = async (): Promise<void> => {
    await navigator.clipboard.writeText(phrase)
    setCopiedType('phrase')
    setTimeout(() => setCopiedType(null), 2000)
  }

  const handleCopyRecoveredWords = async (): Promise<void> => {
    const text = recoveredWords.map((r) => `#${r.index + 1}: ${r.word}`).join(', ')
    await navigator.clipboard.writeText(text)
    setCopiedType('words')
    setTimeout(() => setCopiedType(null), 2000)
  }

  const handleSaveToWallets = async (): Promise<void> => {
    if (savedSuccess || isSaving) return
    setIsSaving(true)
    try {
      await addWallet({
        label: `Recovered-${address.slice(0, 6)}`,
        chain: 'ethereum',
        address,
        derivationPath: "m/44'/60'/0'/0/0",
        seedPhrase: phrase,
      })
      setSavedSuccess(true)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="border border-emerald-800/80 bg-emerald-950/20 rounded-lg p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-900/60 pb-3">
        <div className="flex items-center gap-2 text-emerald-400">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <h3 className="text-base font-semibold text-slate-100">Seed Phrase Recovered Successfully!</h3>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-400">
          Tested {tested.toLocaleString()} candidates in {(elapsedMs / 1000).toFixed(2)}s
        </div>
      </div>

      <div className="space-y-2">
        <span className="text-xs font-medium text-slate-300">Complete Recovered Mnemonic:</span>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 bg-slate-950/80 border border-slate-800 p-3 rounded-lg">
          {words.map((w, idx) => {
            const isRecovered = recoveredIndices.has(idx)
            return (
              <div
                key={idx}
                className={`flex items-center justify-between px-2.5 py-1.5 rounded text-xs font-mono border ${
                  isRecovered
                    ? 'bg-emerald-950/60 border-emerald-500/80 text-emerald-300 font-semibold shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                    : 'bg-slate-900/80 border-slate-800 text-slate-300'
                }`}
              >
                <span className="text-[10px] text-slate-500 mr-1.5">{idx + 1}.</span>
                <span className="truncate">{w}</span>
              </div>
            )
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <div className="text-xs font-mono text-slate-400">
          Derived Address: <span className="text-sky-400 select-all font-semibold">{address}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyRecoveredWords()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {copiedType === 'words' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
            <span>Copy Recovered Word(s)</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyPhrase()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {copiedType === 'phrase' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
            <span>Copy Full Phrase</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSaveToWallets()}
            disabled={savedSuccess || isSaving}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded-md transition-colors cursor-pointer"
          >
            {savedSuccess ? <Check className="w-3.5 h-3.5" /> : <PlusCircle className="w-3.5 h-3.5" />}
            <span>{savedSuccess ? 'Saved to Wallets' : isSaving ? 'Saving...' : 'Save to Wallets'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
