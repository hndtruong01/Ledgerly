// components/vault/custom-pool-panel.tsx — Source selector (Full BIP-39 vs Custom word pool), validation chips with nearest suggestions, Import from text, repeat toggle, and entropy warning
'use client'

import { useRef } from 'react'
import { AlertTriangle, CheckCircle2, FileText, Sparkles, Trash2, Upload, XCircle } from 'lucide-react'
import {
  type CustomPoolAnalysis,
  extractValidBip39WordsFromText,
  type WordPoolSourceMode,
} from '@/lib/custom-pool'
import type { MnemonicWordCount } from '@/types/wallet'

interface CustomPoolPanelProps {
  sourceMode: WordPoolSourceMode
  onChangeSourceMode: (mode: WordPoolSourceMode) => void
  poolText: string
  onChangePoolText: (text: string) => void
  allowRepeats: boolean
  onChangeAllowRepeats: (allow: boolean) => void
  wordCount: MnemonicWordCount
  analysis: CustomPoolAnalysis
  effectiveEntropyBits: number
  attemptsPerValid: number
  disabled?: boolean
}

export const CustomPoolPanel = ({
  sourceMode,
  onChangeSourceMode,
  poolText,
  onChangePoolText,
  allowRepeats,
  onChangeAllowRepeats,
  wordCount,
  analysis,
  effectiveEntropyBits,
  attemptsPerValid,
  disabled = false,
}: CustomPoolPanelProps): React.ReactElement => {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const minDistinctRequired = allowRepeats ? 12 : Math.max(12, wordCount)
  const distinctCount = analysis.distinctValidWords.length
  const isLowEntropy = effectiveEntropyBits < 100

  const handleReplaceTokenAtPosition = (position: number, replacementWord: string): void => {
    const updated = analysis.tokens.map((t) => (t.position === position ? replacementWord : t.word))
    onChangePoolText(updated.join(' '))
  }

  const handleRemoveTokenAtPosition = (position: number): void => {
    const updated = analysis.tokens.filter((t) => t.position !== position).map((t) => t.word)
    onChangePoolText(updated.join(' '))
  }

  const handleExtractBip39FromCurrentText = (): void => {
    const extracted = Array.from(new Set(extractValidBip39WordsFromText(poolText)))
    onChangePoolText(extracted.join(' '))
  }

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const content = await file.text()
      const validWords = Array.from(new Set(extractValidBip39WordsFromText(content)))
      onChangePoolText(validWords.length > 0 ? validWords.join(' ') : content.trim())
    } finally {
      e.target.value = ''
    }
  }

  return (
    <div className="space-y-4 rounded-lg border border-slate-800 bg-slate-950/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium text-slate-300">Entropy Source:</span>
          <div className="inline-flex rounded-md border border-slate-800 bg-slate-900 p-0.5">
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChangeSourceMode('full-bip39')}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer disabled:opacity-50 ${
                sourceMode === 'full-bip39' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'
              }`}
            >
              Full BIP-39 (2048 words)
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChangeSourceMode('custom-pool')}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer disabled:opacity-50 ${
                sourceMode === 'custom-pool' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'
              }`}
            >
              Custom word pool
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
          <span
            className={`px-2.5 py-1 rounded border font-semibold ${
              isLowEntropy
                ? 'bg-rose-950/50 border-rose-700/80 text-rose-300'
                : 'bg-emerald-950/40 border-emerald-800/70 text-emerald-300'
            }`}
          >
            Effective Entropy: {effectiveEntropyBits.toFixed(1)} bits
          </span>
          {attemptsPerValid > 0 && (
            <span className="px-2.5 py-1 rounded border border-slate-800 bg-slate-900 text-slate-300">
              Attempts / valid phrase: <strong className="text-sky-400">{attemptsPerValid.toFixed(1)}</strong>
            </span>
          )}
        </div>
      </div>

      {isLowEntropy && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-md border border-rose-600/80 bg-rose-950/40 px-3.5 py-2.5 text-xs font-semibold text-rose-200"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>Low entropy, test wallets only, never fund.</span>
        </div>
      )}

      {sourceMode === 'custom-pool' && (
        <div className="space-y-3 pt-2 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-300">Sampling Mode:</span>
              <div className="inline-flex rounded-md border border-slate-800 bg-slate-900 p-0.5">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onChangeAllowRepeats(true)}
                  className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                    allowRepeats ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Allow repeats
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onChangeAllowRepeats(false)}
                  className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                    !allowRepeats ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  No repeats
                </button>
              </div>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono rounded border ${
                  distinctCount >= minDistinctRequired && analysis.unknownWords.length === 0
                    ? 'border-emerald-800/70 bg-emerald-950/30 text-emerald-300'
                    : 'border-amber-800/70 bg-amber-950/30 text-amber-300'
                }`}
              >
                {distinctCount >= minDistinctRequired && analysis.unknownWords.length === 0 ? (
                  <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                ) : (
                  <XCircle className="w-3 h-3 text-amber-400" />
                )}
                <span>
                  {distinctCount} / {minDistinctRequired} min distinct valid words
                </span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.csv,.md,text/plain"
                onChange={(e) => void handleFileImport(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={disabled}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded cursor-pointer disabled:opacity-40"
              >
                <Upload className="w-3.5 h-3.5 text-sky-400" />
                <span>Import from text</span>
              </button>
              <button
                type="button"
                disabled={disabled || !poolText.trim()}
                onClick={handleExtractBip39FromCurrentText}
                title="Filter pasted text to keep only valid distinct BIP-39 English words"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-sky-300 bg-sky-950/40 hover:bg-sky-900/50 border border-sky-800/60 rounded cursor-pointer disabled:opacity-40"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Extract BIP-39 words from text</span>
              </button>
              <button
                type="button"
                disabled={disabled || !poolText.trim()}
                onClick={() => onChangePoolText('')}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-400 hover:text-rose-300 bg-slate-900 border border-slate-800 rounded cursor-pointer disabled:opacity-40"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          <textarea
            rows={3}
            disabled={disabled}
            value={poolText}
            onChange={(e) => onChangePoolText(e.target.value)}
            placeholder="Enter or paste at least 12 distinct BIP-39 English words separated by spaces, commas, or newlines..."
            className="w-full px-3 py-2 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500 disabled:opacity-50"
          />

          {analysis.tokens.length > 0 && (
            <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-2 rounded border border-slate-800/80 bg-slate-950/90">
              {analysis.tokens.map((t) => (
                <span
                  key={t.position}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono rounded border ${
                    !t.isValid
                      ? 'border-rose-700/80 bg-rose-950/50 text-rose-300'
                      : t.isDuplicate
                        ? 'border-amber-700/70 bg-amber-950/40 text-amber-300'
                        : 'border-slate-800 bg-slate-900 text-slate-200'
                  }`}
                >
                  <span className="text-[10px] text-slate-500">{t.position}.</span>
                  <span>{t.word}</span>
                  {!disabled && (
                    <button
                      type="button"
                      onClick={() => handleRemoveTokenAtPosition(t.position)}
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
                Unknown non-BIP-39 words detected ({analysis.unknownWords.length}) — click a suggestion to replace:
              </p>
              <div className="space-y-1">
                {analysis.unknownWords.map((item) => (
                  <div key={item.position} className="flex flex-wrap items-center gap-1.5 font-mono">
                    <span className="text-rose-300">#{item.position} &quot;{item.word}&quot; →</span>
                    {item.suggestions.length > 0 ? (
                      item.suggestions.map((sug) => (
                        <button
                          key={sug.index}
                          type="button"
                          disabled={disabled}
                          onClick={() => handleReplaceTokenAtPosition(item.position, sug.word)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded border border-sky-700/70 bg-sky-950/50 text-sky-300 hover:bg-sky-900/60 cursor-pointer"
                        >
                          <Sparkles className="w-2.5 h-2.5" />
                          <span>{sug.word}</span>
                        </button>
                      ))
                    ) : (
                      <span className="text-slate-500 text-[11px]">No close BIP-39 match</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
