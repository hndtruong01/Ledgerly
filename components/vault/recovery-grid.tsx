// components/vault/recovery-grid.tsx — 12 or 24-word grid with '?' placeholder detection and paste bar
'use client'

import { useState } from 'react'
import { ClipboardPaste, HelpCircle, RotateCcw } from 'lucide-react'
import { ENGLISH_WORDLIST } from '@/lib/bip39'

const VALID_WORD_SET = new Set(ENGLISH_WORDLIST)

interface RecoveryGridProps {
  wordCount: 12 | 24
  words: string[]
  onChangeWord: (index: number, val: string) => void
  onPasteFullPhrase: (phrase: string) => void
  onClearAll: () => void
  disabled: boolean
}

export const RecoveryGrid = ({
  wordCount,
  words,
  onChangeWord,
  onPasteFullPhrase,
  onClearAll,
  disabled,
}: RecoveryGridProps): React.ReactElement => {
  const [pasteInput, setPasteInput] = useState<string>('')

  const handleApplyPaste = (): void => {
    if (!pasteInput.trim()) return
    onPasteFullPhrase(pasteInput)
    setPasteInput('')
  }

  const missingCount = words.slice(0, wordCount).filter((w) => !w || w.trim() === '?' || w.trim() === '').length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-300">Mnemonic Words:</span>
          <span
            className={`text-xs font-mono px-2 py-0.5 rounded border ${
              missingCount === 0
                ? 'bg-emerald-950/40 border-emerald-800 text-emerald-400'
                : missingCount <= 2
                  ? 'bg-amber-950/40 border-amber-800 text-amber-400'
                  : 'bg-rose-950/40 border-rose-800 text-rose-400'
            }`}
          >
            {missingCount} missing ({missingCount <= 2 ? 'supported' : 'max 2 supported'})
          </span>
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={onClearAll}
          className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset Grid</span>
        </button>
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          disabled={disabled}
          value={pasteInput}
          onChange={(e) => setPasteInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              handleApplyPaste()
            }
          }}
          placeholder="Paste full phrase with ? for missing words (e.g. apple banana ? dog ... ? zebra)..."
          className="flex-1 px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
        />
        <button
          type="button"
          disabled={disabled || !pasteInput.trim()}
          onClick={handleApplyPaste}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md transition-colors cursor-pointer"
        >
          <ClipboardPaste className="w-3.5 h-3.5" />
          <span>Populate Grid</span>
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
        {Array.from({ length: wordCount }).map((_, idx) => {
          const raw = (words[idx] ?? '').trim().toLowerCase()
          const isMissing = !raw || raw === '?'
          const isValidWord = !isMissing && VALID_WORD_SET.has(raw)

          return (
            <div
              key={idx}
              className={`relative flex items-center border rounded-md bg-slate-950 transition-colors ${
                isMissing
                  ? 'border-amber-500/70 shadow-[0_0_8px_rgba(245,158,11,0.15)]'
                  : isValidWord
                    ? 'border-slate-700 focus-within:border-sky-500'
                    : 'border-rose-500/80'
              }`}
            >
              <span className="pl-2.5 text-[11px] font-mono text-slate-500 select-none pointer-events-none w-7 shrink-0">
                {idx + 1}.
              </span>
              <input
                type="text"
                disabled={disabled}
                value={words[idx] ?? ''}
                placeholder="?"
                onChange={(e) => onChangeWord(idx, e.target.value.toLowerCase())}
                className="w-full pr-7 py-2 text-xs font-mono bg-transparent text-slate-100 placeholder:text-amber-400 placeholder:font-bold focus:outline-none"
              />
              {isMissing && (
                <div className="absolute right-2 text-amber-400 pointer-events-none" title="Missing word">
                  <HelpCircle className="w-3.5 h-3.5" />
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
