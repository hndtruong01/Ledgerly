// components/vault/final-word-helper.tsx — Offline BIP-39 final-word checksum calculator with random fill and 60s idle auto-clear
'use client'

import { useEffect, useMemo, useState } from 'react'
import { Shuffle, Trash2 } from 'lucide-react'
import {
  type Bip39LanguageId,
  getLanguageOption,
  type IndexedBip39Word,
  pickRandomCandidateWord,
  solveValidFinalWords,
} from '@/lib/bip39'

const IDLE_TIMEOUT_SECONDS = 60

export interface FinalWordHelperProps {
  selectedLanguage: Bip39LanguageId
  onInspectCompletedPhrase: (fullPhrase: string) => void
}

export const FinalWordHelper = ({
  selectedLanguage,
  onInspectCompletedPhrase,
}: FinalWordHelperProps): React.ReactElement => {
  const [partialInput, setPartialInput] = useState<string>('')
  const [selectedLastWord, setSelectedLastWord] =
    useState<IndexedBip39Word | null>(null)
  const [secondsUntilClear, setSecondsUntilClear] =
    useState<number>(IDLE_TIMEOUT_SECONDS)

  const result = useMemo(
    () => solveValidFinalWords(partialInput, selectedLanguage),
    [partialInput, selectedLanguage]
  )

  useEffect(() => {
    if (!partialInput.trim()) {
      return
    }
    const timer = setInterval(() => {
      setSecondsUntilClear((prev) => {
        if (prev <= 1) {
          setPartialInput('')
          setSelectedLastWord(null)
          return IDLE_TIMEOUT_SECONDS
        }
        return prev - 1
      })
    }, 1000)

    return () => clearInterval(timer)
  }, [partialInput])

  const handleUpdatePartial = (value: string): void => {
    setPartialInput(value)
    setSelectedLastWord(null)
    setSecondsUntilClear(IDLE_TIMEOUT_SECONDS)
  }

  const handleClear = (): void => {
    setPartialInput('')
    setSelectedLastWord(null)
    setSecondsUntilClear(IDLE_TIMEOUT_SECONDS)
  }

  const handleChooseLastWord = (candidate: IndexedBip39Word): void => {
    setSelectedLastWord(candidate)
    setSecondsUntilClear(IDLE_TIMEOUT_SECONDS)
    const cleanPrefix = partialInput
      .trim()
      .toLowerCase()
      .replace(/[\u3000\s]+/g, ' ')
    onInspectCompletedPhrase(`${cleanPrefix} ${candidate.word}`)
  }

  const handleFillRandom = (): void => {
    const picked = pickRandomCandidateWord(result.validLastWords)
    if (!picked) return
    handleChooseLastWord(picked)
  }

  const langLabel = getLanguageOption(result.detectedLanguage).label

  return (
    <section className="border border-slate-800 bg-slate-900/50 rounded-lg p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Final-Word Checksum Calculator (11 / 14 / 17 / 20 / 23 Words)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Enter the first 11, 14, 17, 20, or 23 words to compute every valid
            last word that satisfies the BIP-39 SHA-256 checksum. Auto-clears
            after 60s idle.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {partialInput.trim().length > 0 && (
            <span className="text-xs font-mono tabular-nums text-amber-400">
              Auto-clear in {secondsUntilClear}s
            </span>
          )}
          <button
            type="button"
            disabled={result.validLastWords.length === 0}
            onClick={handleFillRandom}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 rounded-md hover:bg-sky-300 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span>Fill Random Valid Last Word</span>
          </button>
          <button
            type="button"
            disabled={!partialInput}
            onClick={handleClear}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-400" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <textarea
        rows={2}
        value={partialInput}
        onChange={(e) => handleUpdatePartial(e.target.value)}
        spellCheck={false}
        autoComplete="off"
        placeholder="Enter the first 11, 14, 17, 20, or 23 BIP-39 words separated by spaces..."
        className="w-full p-3 text-base sm:text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
      />

      {result.wordCount > 0 && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-md bg-slate-950 border border-slate-800 font-mono tabular-nums">
            <span>
              Entered Words: <strong>{result.wordCount}</strong> · Language:{' '}
              <strong className="text-sky-400 font-sans">{langLabel}</strong>
            </span>
            {result.isSupportedPartialLength &&
            result.unknownWords.length === 0 ? (
              <span className="text-emerald-400">
                Found <strong>{result.validLastWords.length}</strong> valid word
                #{result.targetTotalWords} candidates
              </span>
            ) : !result.isSupportedPartialLength ? (
              <span className="text-amber-400">
                Enter exactly 11, 14, 17, 20, or 23 words (currently{' '}
                {result.wordCount})
              </span>
            ) : (
              <span className="text-rose-400">
                Contains {result.unknownWords.length} unknown word(s):{' '}
                {result.unknownWords.map((u) => `#${u.position}`).join(', ')}
              </span>
            )}
          </div>

          {selectedLastWord && (
            <div className="p-3.5 rounded-md bg-emerald-950/20 border border-emerald-500/40 flex flex-wrap items-center justify-between gap-2 font-mono">
              <span className="text-emerald-300">
                Selected Final Word #{result.targetTotalWords}:{' '}
                <strong>{selectedLastWord.word}</strong> (Index #
                {String(selectedLastWord.index).padStart(4, '0')} ·{' '}
                {selectedLastWord.binary11})
              </span>
              <span className="text-slate-400 font-sans">
                Loaded into Phrase Inspector above
              </span>
            </div>
          )}

          {result.validLastWords.length > 0 && (
            <div className="max-h-64 overflow-y-auto pr-1 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
              {result.validLastWords.map((entry) => {
                const isSelected = selectedLastWord?.index === entry.index
                return (
                  <button
                    key={entry.index}
                    type="button"
                    onClick={() => handleChooseLastWord(entry)}
                    className={`p-2 rounded border text-left font-mono text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-950/40 border-emerald-400 text-emerald-200'
                        : 'bg-slate-950 border-slate-800 hover:border-sky-500 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-slate-500 tabular-nums text-[11px]">
                        #{String(entry.index).padStart(4, '0')}
                      </span>
                      <span className="font-semibold">{entry.word}</span>
                    </div>
                    <div className="text-[10px] text-slate-500 tabular-nums mt-0.5">
                      {entry.binary11}
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
