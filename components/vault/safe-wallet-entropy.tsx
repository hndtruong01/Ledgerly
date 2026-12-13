// components/vault/safe-wallet-entropy.tsx — Step 2 & 3: Word count selection, optional physical dice/coin entropy input, and generation trigger
'use client'

import { useState } from 'react'
import { ArrowLeft, Cpu, Dices, Lock, Sparkles } from 'lucide-react'

interface Props {
  wordCount: 12 | 24
  onChangeWordCount: (count: 12 | 24) => void
  onGenerate: (userInput: string) => void
  onBack: () => void
  generating: boolean
}

export const SafeWalletEntropy = ({
  wordCount,
  onChangeWordCount,
  onGenerate,
  onBack,
  generating,
}: Props): React.ReactElement => {
  const [userInput, setUserInput] = useState<string>('')

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800 pb-4">
        <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
          <Dices className="w-5 h-5 text-sky-400" />
          Step 2: Entropy & Seed Phrase Parameters
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Select your phrase length and optionally provide your own physical entropy (dice rolls, coin flips).
        </p>
      </div>

      {/* Word Count Selection */}
      <div className="space-y-2">
        <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
          Mnemonic Length
        </label>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onChangeWordCount(12)}
            className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
              wordCount === 12
                ? 'border-sky-500 bg-sky-950/20 text-slate-100'
                : 'border-slate-800 bg-slate-900/50 hover:bg-slate-900 text-slate-400'
            }`}
          >
            <div className="text-sm font-semibold flex items-center justify-between">
              <span>12 Words</span>
              <span className="text-[11px] font-mono text-sky-400">128-bit</span>
            </div>
            <p className="text-xs text-slate-400 mt-1">Standard mobile & hardware wallet length.</p>
          </button>

          <button
            type="button"
            onClick={() => onChangeWordCount(24)}
            className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
              wordCount === 24
                ? 'border-sky-500 bg-sky-950/20 text-slate-100'
                : 'border-slate-800 bg-slate-900/50 hover:bg-slate-900 text-slate-400'
            }`}
          >
            <div className="text-sm font-semibold flex items-center justify-between">
              <span>24 Words</span>
              <span className="text-[11px] font-mono text-sky-400">256-bit</span>
            </div>
            <p className="text-xs text-slate-400 mt-1">Maximum cold-vault entropy & security.</p>
          </button>
        </div>
      </div>

      {/* Dice / Coin / Physical Entropy Box */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
            Optional Physical Entropy (Dice / Coin Flips)
          </label>
          <span className="text-[11px] text-slate-500 font-mono">
            {userInput.length} chars
          </span>
        </div>
        <textarea
          rows={3}
          value={userInput}
          onChange={(e) => setUserInput(e.target.value)}
          placeholder="e.g. D6 rolls (41562341253...), Coin tosses (HTHHTTTHT...), or physical randomness"
          className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-base sm:text-xs text-slate-200 font-mono placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
        />
      </div>

      {/* Mandatory Browser Entropy Note */}
      <div className="p-3.5 rounded-xl border border-sky-500/30 bg-sky-950/10 flex items-start gap-3">
        <Cpu className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
        <div className="text-xs">
          <div className="font-semibold text-slate-200 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-sky-400" />
            Browser Cryptographic Entropy Always Included
          </div>
          <p className="mt-1 text-slate-400 leading-relaxed">
            32 bytes (256 bits) from <code className="text-sky-300 font-mono">crypto.getRandomValues</code> are{' '}
            <strong>always</strong> mixed into the master seed via SHA-256. Even if you provide zero or biased dice rolls,
            the generated phrase is guaranteed to be cryptographically secure and unguessable.
          </p>
        </div>
      </div>

      {/* Controls */}
      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Checklist</span>
        </button>

        <button
          type="button"
          disabled={generating}
          onClick={() => onGenerate(userInput)}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-50 rounded-lg shadow-sm transition-colors cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          <span>{generating ? 'Generating & Verifying...' : 'Generate & Double-Derive'}</span>
        </button>
      </div>
    </div>
  )
}
