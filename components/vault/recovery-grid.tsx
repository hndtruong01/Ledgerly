// components/vault/recovery-grid.tsx — 12 or 24-word recovery grid with mobile-friendly 1/2-column layout and paste bar
'use client'

import { useState } from 'react'
import { ClipboardPaste, RotateCcw } from 'lucide-react'
import { RecoveryCell } from '@/components/vault/recovery-cell'
import type { RecoveryCellHint, RecoverySearchMode } from '@/lib/recovery-helpers'

interface RecoveryGridProps {
  wordCount: 12 | 24
  words: string[]
  hints: Record<number, RecoveryCellHint>
  mode: RecoverySearchMode
  wrongWordPosition: number
  onChangeWord: (index: number, val: string) => void
  onChangeHint: (index: number, hint: RecoveryCellHint) => void
  onPasteFullPhrase: (phrase: string) => void
  onResetAll: () => void
  disabled: boolean
}

export const RecoveryGrid = ({
  wordCount,
  words,
  hints,
  mode,
  wrongWordPosition,
  onChangeWord,
  onChangeHint,
  onPasteFullPhrase,
  onResetAll,
  disabled,
}: RecoveryGridProps): React.ReactElement => {
  const [pasteInput, setPasteInput] = useState<string>('')

  const handleApplyPaste = (): void => {
    if (!pasteInput.trim()) return
    onPasteFullPhrase(pasteInput)
    setPasteInput('')
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="text-xs text-slate-400">
          <span className="font-medium text-slate-200">Mnemonic Input Grid:</span>{' '}
          Type a prefix for BIP-39 autocomplete, tap <span className="font-mono text-amber-300 font-bold">?</span> to toggle a missing word, or add an optional hint (first letters or word length).
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setPasteInput('')
            onResetAll()
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:py-1 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded hover:border-slate-700 hover:text-white transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset All Fields</span>
        </button>
      </div>

      <div className="flex flex-col min-[480px]:flex-row gap-2">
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
          placeholder="Paste full phrase with ? for missing words (e.g. abandon ability ? about ... ? zoo)..."
          autoComplete="off"
          className="flex-1 px-3 py-2 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
        />
        <button
          type="button"
          disabled={disabled || !pasteInput.trim()}
          onClick={handleApplyPaste}
          className="justify-center inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md transition-colors cursor-pointer shrink-0"
        >
          <ClipboardPaste className="w-3.5 h-3.5" />
          <span>Populate Grid</span>
        </button>
      </div>

      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
        {Array.from({ length: wordCount }).map((_, idx) => (
          <RecoveryCell
            key={idx}
            index={idx}
            value={words[idx] ?? ''}
            hint={hints[idx] ?? { prefix: '', length: null }}
            onChangeWord={onChangeWord}
            onChangeHint={onChangeHint}
            disabled={disabled}
            isTargetWrongSlot={mode === 'wrong-word' && wrongWordPosition === idx}
          />
        ))}
      </div>
    </div>
  )
}
