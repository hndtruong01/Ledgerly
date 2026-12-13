// components/vault/recovery-word-pool-input.tsx — Word pool input (12 to 16 known words) with BIP-39 validation, nearest suggestions, and 10^11 cap guidance
'use client'

import { CheckCircle2, RotateCcw, Sparkles, XCircle } from 'lucide-react'
import { analyzeCustomWordPool } from '@/lib/custom-pool'

interface RecoveryWordPoolInputProps {
  poolText: string
  onChangePoolText: (val: string) => void
  onResetAll: () => void
  disabled?: boolean
}

export const RecoveryWordPoolInput = ({
  poolText,
  onChangePoolText,
  onResetAll,
  disabled = false,
}: RecoveryWordPoolInputProps): React.ReactElement => {
  const analysis = analyzeCustomWordPool(poolText)
  const wordCount = analysis.tokens.length
  const isCountInRange = wordCount >= 12 && wordCount <= 16

  const handleReplaceWord = (position: number, replacement: string): void => {
    const next = analysis.tokens.map((t) => (t.position === position ? replacement : t.word))
    onChangePoolText(next.join(' '))
  }

  const handleRemoveWord = (position: number): void => {
    const next = analysis.tokens.filter((t) => t.position !== position).map((t) => t.word)
    onChangePoolText(next.join(' '))
  }

  return (
    <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-200">
            Known Word Pool (12 to 16 words)
          </span>
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono rounded border ${
              isCountInRange && analysis.unknownWords.length === 0
                ? 'border-emerald-800/70 bg-emerald-950/30 text-emerald-300'
                : 'border-amber-800/70 bg-amber-950/30 text-amber-300'
            }`}
          >
            {isCountInRange && analysis.unknownWords.length === 0 ? (
              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
            ) : (
              <XCircle className="w-3 h-3 text-amber-400" />
            )}
            <span>{wordCount} / 12–16 words</span>
          </span>
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={onResetAll}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded cursor-pointer disabled:opacity-40"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset All</span>
        </button>
      </div>

      <p className="text-xs text-slate-400">
        Enter 12 to 16 known BIP-39 words in any order. The worker searches ordered 12-word or 24-word arrangements from the pool, prefilters by checksum, and derives index 0 to 5 at your chosen path preset. Searches above 10<sup>11</sup> combinations are refused.
      </p>

      <textarea
        rows={3}
        disabled={disabled}
        value={poolText}
        onChange={(e) => onChangePoolText(e.target.value)}
        placeholder="Enter 12 to 16 known BIP-39 words separated by spaces, commas, or newlines..."
        className="w-full px-3 py-2 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500 disabled:opacity-50"
      />

      {analysis.tokens.length > 0 && (
        <div className="flex flex-wrap gap-1.5 p-2.5 rounded border border-slate-800/80 bg-slate-950/90">
          {analysis.tokens.map((t) => (
            <span
              key={t.position}
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-mono rounded border ${
                !t.isValid
                  ? 'border-rose-700/80 bg-rose-950/50 text-rose-300'
                  : 'border-slate-800 bg-slate-900 text-slate-200'
              }`}
            >
              <span className="text-[10px] text-slate-500">{t.position}.</span>
              <span>{t.word}</span>
              {!disabled && (
                <button
                  type="button"
                  onClick={() => handleRemoveWord(t.position)}
                  className="ml-0.5 text-slate-500 hover:text-rose-300 cursor-pointer"
                  title="Remove word"
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {analysis.unknownWords.length > 0 && (
        <div className="space-y-1.5 rounded-md border border-rose-800/70 bg-rose-950/25 p-2.5 text-xs">
          <p className="font-semibold text-rose-300">
            Unknown non-BIP-39 words ({analysis.unknownWords.length}) — click a suggestion to fix:
          </p>
          <div className="space-y-1">
            {analysis.unknownWords.map((item) => (
              <div key={item.position} className="flex flex-wrap items-center gap-1.5 font-mono">
                <span className="text-rose-300">#{item.position} &quot;{item.word}&quot; →</span>
                {item.suggestions.map((sug) => (
                  <button
                    key={sug.index}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleReplaceWord(item.position, sug.word)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded border border-sky-700/70 bg-sky-950/50 text-sky-300 hover:bg-sky-900/60 cursor-pointer"
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    <span>{sug.word}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
